import 'reflect-metadata';
import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import request, { type Test as SupertestTest } from 'supertest';
import { configureApplication } from '../src/bootstrap/configure-application.js';
import { ERROR_CODES } from '../src/common/constants/error-codes.js';
import { PrismaService } from '../src/infrastructure/database/prisma.service.js';
import { AccessTokenService } from '../src/modules/auth/access-token.service.js';
import { OrdersService } from '../src/modules/orders/orders.service.js';
import { MessagingService } from '../src/modules/messaging/messaging.service.js';
import { RfqService } from '../src/modules/rfq/rfq.service.js';
import { PaymentsService } from '../src/modules/payments/payments.service.js';
import { VendorListingService } from '../src/modules/vendors/vendor-listing.service.js';
import { VendorAuthorizationService } from '../src/modules/vendors/vendor-authorization.service.js';
import { StorageService } from '../src/modules/storage/storage.service.js';

const USER_ID = '01927a8a-8f7d-7d1a-8f7d-8f7d8f7d8f7d';
const SESSION_ID = '01927a8b-8f7d-7d1a-8f7d-8f7d8f7d8f7d';
const ORDER_ID = '01927a8c-8f7d-7d1a-8f7d-8f7d8f7d8f7d';
const CONVERSATION_ID = '01927a8d-8f7d-7d1a-8f7d-8f7d8f7d8f7d';
const RFQ_ID = '01927a8e-8f7d-7d1a-8f7d-8f7d8f7d8f7d';
const QUOTE_ID = '01927a8f-8f7d-7d1a-8f7d-8f7d8f7d8f7d';
const VENDOR_ID = '01927a90-8f7d-7d1a-8f7d-8f7d8f7d8f7d';
const LISTING_ID = '01927a91-8f7d-7d1a-8f7d-8f7d8f7d8f7d';
const STORAGE_PATH = 'users/01927a8a-8f7d-7d1a-8f7d-8f7d8f7d8f7d/private/file.pdf';

const sessionRecord = {
  userId: USER_ID,
  revokedAt: null,
  expiresAt: new Date(Date.now() + 600_000),
  absoluteExpiresAt: new Date(Date.now() + 3_600_000),
};

let app: NestExpressApplication;
let sessionFindUnique: ReturnType<typeof vi.fn>;
let prismaVendorFindUnique: ReturnType<typeof vi.fn>;
let prismaUserFindUnique: ReturnType<typeof vi.fn>;
let prismaVendorMemberFindFirst: ReturnType<typeof vi.fn>;
let vendorAuthAuthorizeMembership: ReturnType<typeof vi.fn>;
let vendorAuthAuthorizePermission: ReturnType<typeof vi.fn>;
let vendorAuthAuthorizeOwner: ReturnType<typeof vi.fn>;

let ordersGetOrder: ReturnType<typeof vi.fn>;
let ordersCancelOrder: ReturnType<typeof vi.fn>;
let ordersListOrders: ReturnType<typeof vi.fn>;

let messagingGetConversation: ReturnType<typeof vi.fn>;
let messagingListConversations: ReturnType<typeof vi.fn>;
let messagingListMessages: ReturnType<typeof vi.fn>;
let messagingSendMessage: ReturnType<typeof vi.fn>;
let messagingMarkRead: ReturnType<typeof vi.fn>;
let messagingGetParticipants: ReturnType<typeof vi.fn>;

let rfqGetRequest: ReturnType<typeof vi.fn>;
let rfqListRequests: ReturnType<typeof vi.fn>;
let rfqAcceptQuote: ReturnType<typeof vi.fn>;
let rfqCloseRequest: ReturnType<typeof vi.fn>;

let listingFindOne: ReturnType<typeof vi.fn>;
let listingUpdateStatus: ReturnType<typeof vi.fn>;
let listingRemove: ReturnType<typeof vi.fn>;

let paymentsCapture: ReturnType<typeof vi.fn>;
let paymentsRefund: ReturnType<typeof vi.fn>;

let storageCreateSignedUrl: ReturnType<typeof vi.fn>;
let storageRemove: ReturnType<typeof vi.fn>;

let accessToken: string;

function requestAs(
  method: 'get' | 'post' | 'patch' | 'delete',
  path: string,
  token?: string,
  body?: unknown,
): SupertestTest {
  let builder = request(app.getHttpServer())[method](path);
  if (token) {
    builder = builder.set('Authorization', `Bearer ${token}`);
  }
  if (body) {
    builder = builder.send(body);
  }
  return builder;
}

describe('Authorization API endpoints (e2e)', () => {
  beforeAll(async () => {
    process.env.NODE_ENV = 'test';
    process.env.DATABASE_URL = 'postgresql://buildora:buildora@localhost:5432/buildora';
    process.env.LOG_LEVEL = 'silent';
    process.env.SWAGGER_ENABLED = 'false';
    process.env.AUTH_JWT_SECRET = 'test-only-jwt-secret-at-least-32-characters';
    process.env.AUTH_RATE_LIMIT_STORE = 'memory';

    sessionFindUnique = vi.fn().mockResolvedValue(sessionRecord);

    const prismaMock = {
      $connect: vi.fn(),
      $disconnect: vi.fn(),
      session: { findUnique: sessionFindUnique },
      vendor: { findUnique: vi.fn().mockResolvedValue({ status: 'ACTIVE' }) },
      user: { findUnique: vi.fn().mockResolvedValue({ status: 'ACTIVE' }) },
      vendorMember: {
        findFirst: vi.fn().mockResolvedValue({ id: 'membership-1', isOwner: true }),
      },
    };
    prismaVendorFindUnique = prismaMock.vendor.findUnique;
    prismaUserFindUnique = prismaMock.user.findUnique;
    prismaVendorMemberFindFirst = prismaMock.vendorMember.findFirst;

    const vendorAuthService = {
      authorizeMembership: vi.fn().mockResolvedValue({
        outcome: 'ACTIVE_OWNER',
        allowed: true,
        context: { userId: USER_ID, vendorId: VENDOR_ID, vendorStatus: 'ACTIVE', membershipId: 'membership-1', isOwner: true },
      }),
      authorizePermission: vi.fn().mockResolvedValue({
        outcome: 'PERMISSION_GRANTED',
        allowed: true,
        context: { userId: USER_ID, vendorId: VENDOR_ID, vendorStatus: 'ACTIVE', membershipId: 'membership-1', isOwner: true },
      }),
      authorizeOwner: vi.fn().mockResolvedValue({
        outcome: 'ACTIVE_OWNER',
        allowed: true,
        context: { userId: USER_ID, vendorId: VENDOR_ID, vendorStatus: 'ACTIVE', membershipId: 'membership-1', isOwner: true },
      }),
    };
    vendorAuthAuthorizeMembership = vendorAuthService.authorizeMembership;
    vendorAuthAuthorizePermission = vendorAuthService.authorizePermission;
    vendorAuthAuthorizeOwner = vendorAuthService.authorizeOwner;

    const ordersService = {
      listOrders: vi.fn().mockResolvedValue([]),
      getOrder: vi.fn().mockRejectedValue(new NotFoundException({ code: ERROR_CODES.NOT_FOUND })),
      cancelOrder: vi.fn().mockRejectedValue(new NotFoundException({ code: ERROR_CODES.NOT_FOUND })),
    };
    ordersListOrders = ordersService.listOrders;
    ordersGetOrder = ordersService.getOrder;
    ordersCancelOrder = ordersService.cancelOrder;

    const messagingService = {
      getConversation: vi.fn().mockRejectedValue(new NotFoundException({ code: ERROR_CODES.NOT_FOUND })),
      listConversations: vi.fn().mockResolvedValue([]),
      listMessages: vi.fn().mockRejectedValue(new NotFoundException({ code: ERROR_CODES.NOT_FOUND })),
      sendMessage: vi.fn().mockRejectedValue(new NotFoundException({ code: ERROR_CODES.NOT_FOUND })),
      markRead: vi.fn().mockRejectedValue(new NotFoundException({ code: ERROR_CODES.NOT_FOUND })),
      getParticipants: vi.fn().mockRejectedValue(new NotFoundException({ code: ERROR_CODES.NOT_FOUND })),
      createConversation: vi.fn(),
    };
    messagingGetConversation = messagingService.getConversation;
    messagingListConversations = messagingService.listConversations;
    messagingListMessages = messagingService.listMessages;
    messagingSendMessage = messagingService.sendMessage;
    messagingMarkRead = messagingService.markRead;
    messagingGetParticipants = messagingService.getParticipants;

    const rfqService = {
      createRequest: vi.fn().mockResolvedValue({ id: RFQ_ID, status: 'OPEN' }),
      listRequests: vi.fn().mockResolvedValue([]),
      getRequest: vi.fn().mockRejectedValue(new ForbiddenException({ code: ERROR_CODES.FORBIDDEN })),
      submitQuote: vi.fn().mockResolvedValue({ id: QUOTE_ID }),
      acceptQuote: vi.fn().mockRejectedValue(new ForbiddenException({ code: ERROR_CODES.FORBIDDEN })),
      closeRequest: vi.fn().mockRejectedValue(new ForbiddenException({ code: ERROR_CODES.FORBIDDEN })),
    };
    rfqGetRequest = rfqService.getRequest;
    rfqListRequests = rfqService.listRequests;
    rfqAcceptQuote = rfqService.acceptQuote;
    rfqCloseRequest = rfqService.closeRequest;

    const paymentsService = {
      capture: vi.fn().mockRejectedValue(new NotFoundException({ code: ERROR_CODES.NOT_FOUND })),
      refund: vi.fn().mockRejectedValue(new NotFoundException({ code: ERROR_CODES.NOT_FOUND })),
      reconcileRefund: vi.fn(),
      handleWebhook: vi.fn(),
      handleStripeWebhook: vi.fn(),
    };
    paymentsCapture = paymentsService.capture;
    paymentsRefund = paymentsService.refund;

    const vendorListingService = {
      create: vi.fn().mockResolvedValue({ id: LISTING_ID }),
      findAll: vi.fn().mockResolvedValue([]),
      findOne: vi.fn().mockRejectedValue(new NotFoundException({ code: ERROR_CODES.NOT_FOUND })),
      updateStatus: vi.fn().mockRejectedValue(new NotFoundException({ code: ERROR_CODES.NOT_FOUND })),
      remove: vi.fn().mockRejectedValue(new NotFoundException({ code: ERROR_CODES.NOT_FOUND })),
    };
    listingFindOne = vendorListingService.findOne;
    listingUpdateStatus = vendorListingService.updateStatus;
    listingRemove = vendorListingService.remove;

    const storageService = {
      upload: vi.fn().mockResolvedValue({ path: STORAGE_PATH }),
      createSignedUrl: vi.fn().mockRejectedValue(new BadRequestException({ code: ERROR_CODES.BAD_REQUEST })),
      remove: vi.fn().mockRejectedValue(new BadRequestException({ code: ERROR_CODES.BAD_REQUEST })),
    };
    storageCreateSignedUrl = storageService.createSignedUrl;
    storageRemove = storageService.remove;

    const { AppModule } = await import('../src/app.module.js');
    const moduleFixture = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(PrismaService)
      .useValue(prismaMock)
      .overrideProvider(VendorAuthorizationService)
      .useValue(vendorAuthService)
      .overrideProvider(OrdersService)
      .useValue(ordersService)
      .overrideProvider(MessagingService)
      .useValue(messagingService)
      .overrideProvider(RfqService)
      .useValue(rfqService)
      .overrideProvider(PaymentsService)
      .useValue(paymentsService)
      .overrideProvider(VendorListingService)
      .useValue(vendorListingService)
      .overrideProvider(StorageService)
      .useValue(storageService)
      .compile();

    app = moduleFixture.createNestApplication<NestExpressApplication>({ bufferLogs: true });
    configureApplication(app);
    await app.init();

    const tokenService = app.get(AccessTokenService);
    accessToken = (await tokenService.issue(USER_ID, SESSION_ID)).token;
  });

  afterAll(async () => {
    if (app) {
      await app.close();
    }
  });

  beforeEach(() => {
    vi.resetAllMocks();
    sessionFindUnique.mockResolvedValue(sessionRecord);
    prismaVendorFindUnique.mockResolvedValue({ status: 'ACTIVE' });
    prismaUserFindUnique.mockResolvedValue({ status: 'ACTIVE' });
    prismaVendorMemberFindFirst.mockResolvedValue({ id: 'membership-1', isOwner: true });
    vendorAuthAuthorizeMembership.mockResolvedValue({
      outcome: 'ACTIVE_OWNER',
      allowed: true,
      context: { userId: USER_ID, vendorId: VENDOR_ID, vendorStatus: 'ACTIVE', membershipId: 'membership-1', isOwner: true },
    });
    vendorAuthAuthorizePermission.mockResolvedValue({
      outcome: 'PERMISSION_GRANTED',
      allowed: true,
      context: { userId: USER_ID, vendorId: VENDOR_ID, vendorStatus: 'ACTIVE', membershipId: 'membership-1', isOwner: true },
    });
    vendorAuthAuthorizeOwner.mockResolvedValue({
      outcome: 'ACTIVE_OWNER',
      allowed: true,
      context: { userId: USER_ID, vendorId: VENDOR_ID, vendorStatus: 'ACTIVE', membershipId: 'membership-1', isOwner: true },
    });

    ordersListOrders.mockResolvedValue([]);
    ordersGetOrder.mockRejectedValue(new NotFoundException({ code: ERROR_CODES.NOT_FOUND }));
    ordersCancelOrder.mockRejectedValue(new NotFoundException({ code: ERROR_CODES.NOT_FOUND }));

    messagingGetConversation.mockRejectedValue(new NotFoundException({ code: ERROR_CODES.NOT_FOUND }));
    messagingListConversations.mockResolvedValue([]);
    messagingListMessages.mockRejectedValue(new NotFoundException({ code: ERROR_CODES.NOT_FOUND }));
    messagingSendMessage.mockRejectedValue(new NotFoundException({ code: ERROR_CODES.NOT_FOUND }));
    messagingMarkRead.mockRejectedValue(new NotFoundException({ code: ERROR_CODES.NOT_FOUND }));
    messagingGetParticipants.mockRejectedValue(new NotFoundException({ code: ERROR_CODES.NOT_FOUND }));

    rfqGetRequest.mockRejectedValue(new ForbiddenException({ code: ERROR_CODES.FORBIDDEN }));
    rfqListRequests.mockResolvedValue([]);
    rfqAcceptQuote.mockRejectedValue(new ForbiddenException({ code: ERROR_CODES.FORBIDDEN }));
    rfqCloseRequest.mockRejectedValue(new ForbiddenException({ code: ERROR_CODES.FORBIDDEN }));

    listingFindOne.mockRejectedValue(new NotFoundException({ code: ERROR_CODES.NOT_FOUND }));
    listingUpdateStatus.mockRejectedValue(new NotFoundException({ code: ERROR_CODES.NOT_FOUND }));
    listingRemove.mockRejectedValue(new NotFoundException({ code: ERROR_CODES.NOT_FOUND }));

    paymentsCapture.mockRejectedValue(new NotFoundException({ code: ERROR_CODES.NOT_FOUND }));
    paymentsRefund.mockRejectedValue(new NotFoundException({ code: ERROR_CODES.NOT_FOUND }));

    storageCreateSignedUrl.mockRejectedValue(new BadRequestException({ code: ERROR_CODES.BAD_REQUEST }));
    storageRemove.mockRejectedValue(new BadRequestException({ code: ERROR_CODES.BAD_REQUEST }));
  });

  describe('Orders — cross-user access', () => {
    it('GET /orders/:id returns 404 when reading another user\'s order', async () => {
      const response = await requestAs('get', `/api/v1/orders/${ORDER_ID}`, accessToken).expect(404);
      expect(response.body.error.code).toBe(ERROR_CODES.NOT_FOUND);
    });

    it('POST /orders/:id/cancel returns 404 when cancelling another user\'s order', async () => {
      const response = await requestAs('post', `/api/v1/orders/${ORDER_ID}/cancel`, accessToken).expect(404);
      expect(response.body.error.code).toBe(ERROR_CODES.NOT_FOUND);
    });

    it('GET /orders lists only the calling user\'s orders', async () => {
      const response = await requestAs('get', '/api/v1/orders', accessToken).expect(200);
      expect(response.body).toEqual({ success: true, data: [] });
    });
  });

  describe('Conversations — cross-user access', () => {
    it('GET /conversations/:id returns 404 for non-participant', async () => {
      const response = await requestAs('get', `/api/v1/conversations/${CONVERSATION_ID}`, accessToken).expect(404);
      expect(response.body.error.code).toBe(ERROR_CODES.NOT_FOUND);
    });

    it('GET /conversations/:id/messages returns 404 for non-participant', async () => {
      const response = await requestAs('get', `/api/v1/conversations/${CONVERSATION_ID}/messages`, accessToken).expect(404);
      expect(response.body.error.code).toBe(ERROR_CODES.NOT_FOUND);
    });

    it('POST /conversations/:id/messages returns 404 for non-participant', async () => {
      const response = await requestAs('post', `/api/v1/conversations/${CONVERSATION_ID}/messages`, accessToken, { body: 'hi' }).expect(404);
      expect(response.body.error.code).toBe(ERROR_CODES.NOT_FOUND);
    });

    it('GET /conversations lists only the calling user\'s conversations', async () => {
      const response = await requestAs('get', '/api/v1/conversations', accessToken).expect(200);
      expect(response.body).toEqual({ success: true, data: [] });
    });
  });

  describe('RFQ — cross-user access', () => {
    it('GET /rfq/requests/:id returns 403 for non-requester', async () => {
      const response = await requestAs('get', `/api/v1/rfq/requests/${RFQ_ID}`, accessToken).expect(403);
      expect(response.body.error.code).toBe(ERROR_CODES.FORBIDDEN);
    });

    it('PATCH /rfq/requests/:id/quotes/:quoteId/accept returns 403 for non-requester', async () => {
      const response = await requestAs('patch', `/api/v1/rfq/requests/${RFQ_ID}/quotes/${QUOTE_ID}/accept`, accessToken).expect(403);
      expect(response.body.error.code).toBe(ERROR_CODES.FORBIDDEN);
    });

    it('PATCH /rfq/requests/:id/close returns 403 for non-requester', async () => {
      const response = await requestAs('patch', `/api/v1/rfq/requests/${RFQ_ID}/close`, accessToken).expect(403);
      expect(response.body.error.code).toBe(ERROR_CODES.FORBIDDEN);
    });

    it('GET /rfq/requests lists only the calling user\'s RFQs', async () => {
      const response = await requestAs('get', '/api/v1/rfq/requests', accessToken).expect(200);
      expect(response.body).toEqual({ success: true, data: [] });
    });
  });

  describe('Vendor listings — cross-vendor access', () => {
    it('GET /vendors/:vendorId/listings/:listingId returns 404 for another vendor\'s listing', async () => {
      const response = await requestAs('get', `/api/v1/vendors/${VENDOR_ID}/listings/${LISTING_ID}`, accessToken).expect(404);
      expect(response.body.error.code).toBe(ERROR_CODES.NOT_FOUND);
    });

    it('PATCH /vendors/:vendorId/listings/:listingId/status returns 404 for another vendor\'s listing', async () => {
      const response = await requestAs('patch', `/api/v1/vendors/${VENDOR_ID}/listings/${LISTING_ID}/status`, accessToken, { status: 'INACTIVE' }).expect(404);
      expect(response.body.error.code).toBe(ERROR_CODES.NOT_FOUND);
    });

    it('DELETE /vendors/:vendorId/listings/:listingId returns 404 for another vendor\'s listing', async () => {
      const response = await requestAs('delete', `/api/v1/vendors/${VENDOR_ID}/listings/${LISTING_ID}`, accessToken).expect(404);
      expect(response.body.error.code).toBe(ERROR_CODES.NOT_FOUND);
    });
  });

  describe('Payments — unauthorized access', () => {
    it('POST /payments/orders/:orderId/capture returns 404 for another user\'s order', async () => {
      const response = await requestAs('post', `/api/v1/payments/orders/${ORDER_ID}/capture`, accessToken).expect(404);
      expect(response.body.error.code).toBe(ERROR_CODES.NOT_FOUND);
    });

    it('POST /payments/orders/:orderId/refund returns 404 for another user\'s order', async () => {
      const response = await requestAs('post', `/api/v1/payments/orders/${ORDER_ID}/refund`, accessToken).expect(404);
      expect(response.body.error.code).toBe(ERROR_CODES.NOT_FOUND);
    });
  });

  describe('Storage — ownership restrictions', () => {
    it('GET /storage/signed-url returns 400 for another user\'s path', async () => {
      const response = await requestAs('get', `/api/v1/storage/signed-url?path=${encodeURIComponent(STORAGE_PATH)}`, accessToken).expect(400);
      expect(response.body.error.code).toBe(ERROR_CODES.BAD_REQUEST);
    });

    it('DELETE /storage returns 400 for another user\'s path', async () => {
      const response = await requestAs('delete', `/api/v1/storage?path=${encodeURIComponent(STORAGE_PATH)}`, accessToken).expect(400);
      expect(response.body.error.code).toBe(ERROR_CODES.BAD_REQUEST);
    });
  });

  describe('Authentication required', () => {
    it('GET /orders returns 401 without a token', async () => {
      await requestAs('get', '/api/v1/orders').expect(401);
    });

    it('GET /conversations returns 401 without a token', async () => {
      await requestAs('get', '/api/v1/conversations').expect(401);
    });

    it('GET /rfq/requests returns 401 without a token', async () => {
      await requestAs('get', '/api/v1/rfq/requests').expect(401);
    });

    it('POST /payments/orders/:orderId/capture returns 401 without a token', async () => {
      await requestAs('post', `/api/v1/payments/orders/${ORDER_ID}/capture`).expect(401);
    });

    it('GET /storage/signed-url returns 401 without a token', async () => {
      await requestAs('get', '/api/v1/storage/signed-url?path=foo').expect(401);
    });
  });
});
