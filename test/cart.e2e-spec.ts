import 'reflect-metadata';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import request, { type Test as SupertestTest } from 'supertest';
import { configureApplication } from '../src/bootstrap/configure-application.js';
import { ERROR_CODES } from '../src/common/constants/error-codes.js';
import { PrismaService } from '../src/infrastructure/database/prisma.service.js';
import { AccessTokenService } from '../src/modules/auth/access-token.service.js';
import { CartService } from '../src/modules/cart/cart.service.js';

const USER_ID = '11111111-1111-4111-8111-111111111111';
const SESSION_ID = '22222222-2222-4222-8222-222222222222';
const LISTING_ID = '01927a8a-8f7d-7d1a-8f7d-8f7d8f7d8f7d';

const sessionRecord = {
  userId: USER_ID,
  revokedAt: null,
  expiresAt: new Date(Date.now() + 600_000),
  absoluteExpiresAt: new Date(Date.now() + 3_600_000),
};

const cartItems = [
  { id: 'cart-item-1', listingId: LISTING_ID, quantity: 2 },
];

let app: NestExpressApplication;
let cartService: {
  getCart: ReturnType<typeof vi.fn>;
  addItem: ReturnType<typeof vi.fn>;
  updateItem: ReturnType<typeof vi.fn>;
  removeItem: ReturnType<typeof vi.fn>;
  clear: ReturnType<typeof vi.fn>;
};
let sessionFindUnique: ReturnType<typeof vi.fn>;
let accessToken: string;

function requestAs(
  method: 'get' | 'post' | 'patch' | 'delete',
  path: string,
  accessToken?: string,
  body?: unknown,
): SupertestTest {
  let builder = request(app.getHttpServer())[method](path);
  if (accessToken) {
    builder = builder.set('Authorization', `Bearer ${accessToken}`);
  }
  if (body) {
    builder = builder.send(body);
  }
  return builder;
}

describe('Cart endpoints (e2e)', () => {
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
    };

    cartService = {
      getCart: vi.fn().mockResolvedValue({
        id: 'cart-1',
        userId: USER_ID,
        items: cartItems,
      }),
      addItem: vi.fn().mockResolvedValue({
        id: 'cart-1',
        userId: USER_ID,
        items: [...cartItems, { id: 'cart-item-2', listingId: LISTING_ID, quantity: 1 }],
      }),
      updateItem: vi.fn().mockResolvedValue({ id: 'cart-1', userId: USER_ID, items: cartItems }),
      removeItem: vi.fn().mockResolvedValue({ id: 'cart-1', userId: USER_ID, items: [] }),
      clear: vi.fn().mockResolvedValue({ id: 'cart-1', userId: USER_ID, items: [] }),
    };

    const { AppModule } = await import('../src/app.module.js');
    const moduleFixture = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(PrismaService)
      .useValue(prismaMock)
      .overrideProvider(CartService)
      .useValue(cartService)
      .compile();

    app = moduleFixture.createNestApplication<NestExpressApplication>({ bufferLogs: true });
    configureApplication(app);
    await app.init();

    const token = await app.get(AccessTokenService).issue(USER_ID, SESSION_ID);
    accessToken = token.token;
  });

  afterAll(async () => {
    if (app) {
      await app.close();
    }
  });

  beforeEach(() => {
    vi.resetAllMocks();
    sessionFindUnique.mockResolvedValue(sessionRecord);
    cartService.getCart.mockResolvedValue({ id: 'cart-1', userId: USER_ID, items: cartItems });
    cartService.addItem.mockResolvedValue({
      id: 'cart-1',
      userId: USER_ID,
      items: [...cartItems, { id: 'cart-item-2', listingId: LISTING_ID, quantity: 1 }],
    });
    cartService.updateItem.mockResolvedValue({ id: 'cart-1', userId: USER_ID, items: cartItems });
    cartService.removeItem.mockResolvedValue({ id: 'cart-1', userId: USER_ID, items: [] });
    cartService.clear.mockResolvedValue({ id: 'cart-1', userId: USER_ID, items: [] });
  });

  it('GET /cart returns 401 without an access token', async () => {
    const response = await requestAs('get', '/api/v1/cart').expect(401);
    expect(response.body.error.code).toBe(ERROR_CODES.INVALID_ACCESS_TOKEN);
    expect(cartService.getCart).not.toHaveBeenCalled();
  });

  it('GET /cart returns the cart envelope for an authenticated user', async () => {
    const response = await requestAs('get', '/api/v1/cart', accessToken).expect(200);
    expect(response.body).toEqual({
      success: true,
      data: { id: 'cart-1', userId: USER_ID, items: cartItems },
    });
    expect(cartService.getCart).toHaveBeenCalledWith(USER_ID);
  });

  it('POST /cart/items rejects missing required fields', async () => {
    const response = await requestAs('post', '/api/v1/cart/items', accessToken, {}).expect(400);
    expect(response.body.error.code).toBe(ERROR_CODES.VALIDATION_ERROR);
    expect(cartService.addItem).not.toHaveBeenCalled();
  });

  it('POST /cart/items adds an item and returns the envelope', async () => {
    const response = await requestAs('post', '/api/v1/cart/items', accessToken, {
      listingId: LISTING_ID,
      quantity: 1,
    }).expect(201);

    expect(response.body).toEqual({ success: true, data: expect.any(Object) });
    expect(cartService.addItem).toHaveBeenCalledWith(USER_ID, LISTING_ID, 1);
  });

  it('PATCH /cart/items/:itemId rejects invalid UUID', async () => {
    const response = await requestAs('patch', '/api/v1/cart/items/not-a-uuid', accessToken, {
      quantity: 1,
    }).expect(400);
    expect(response.body.error.code).toBe(ERROR_CODES.BAD_REQUEST);
  });

  it('PATCH /cart/items/:itemId updates quantity', async () => {
    const itemId = '01927a8a-8f7d-7d1a-8f7d-8f7d8f7d8f7d';
    cartService.updateItem.mockResolvedValueOnce({ id: 'cart-1', userId: USER_ID, items: cartItems });
    const response = await requestAs('patch', `/api/v1/cart/items/${itemId}`, accessToken, {
      quantity: 5,
    }).expect(200);

    expect(response.body.success).toBe(true);
    expect(cartService.updateItem).toHaveBeenCalledWith(USER_ID, itemId, 5);
  });

  it('DELETE /cart/items/:itemId removes an item', async () => {
    const itemId = '01927a8a-8f7d-7d1a-8f7d-8f7d8f7d8f7d';
    await requestAs('delete', `/api/v1/cart/items/${itemId}`, accessToken).expect(200);
    expect(cartService.removeItem).toHaveBeenCalledWith(USER_ID, itemId);
  });

  it('DELETE /cart clears the cart', async () => {
    const response = await requestAs('delete', '/api/v1/cart', accessToken).expect(200);
    expect(response.body.success).toBe(true);
    expect(cartService.clear).toHaveBeenCalledWith(USER_ID);
  });
});
