import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { RealtimeService } from '../realtime/realtime.service.js';
import { NotificationService } from '../notifications/notification.service.js';
import type { CreateConversationDto } from './dto/create-conversation.dto.js';
import type { SendMessageDto } from './dto/send-message.dto.js';
import type { ConversationResponseDto } from './dto/conversation-response.dto.js';
import type { MessageResponseDto } from './dto/message-response.dto.js';
import type { ParticipantResponseDto } from './dto/participant-response.dto.js';
import type { MessagingContactDto } from './dto/messaging-contact.dto.js';

interface CounterpartInfo {
  counterpartName: string | null;
  counterpartKind: 'vendor' | 'user' | null;
  counterpartId: string | null;
}

interface ParticipantRow {
  id: string;
  conversationId: string;
  userId: string;
  vendorId: string | null;
  joinedAt: Date;
  lastReadAt: Date | null;
}

interface MessageRow {
  id: string;
  conversationId: string;
  senderUserId: string;
  senderVendorId: string | null;
  body: string | null;
  attachments: unknown;
  createdAt: Date;
}

interface ConversationRow {
  id: string;
  type: string;
  subject: string | null;
  createdById: string;
  createdAt: Date;
  updatedAt: Date;
}

function toParticipant(row: ParticipantRow): ParticipantResponseDto {
  return {
    id: row.id,
    userId: row.userId,
    vendorId: row.vendorId,
    joinedAt: row.joinedAt,
    lastReadAt: row.lastReadAt,
  };
}

function toMessage(row: MessageRow): MessageResponseDto {
  return {
    id: row.id,
    conversationId: row.conversationId,
    senderUserId: row.senderUserId,
    senderVendorId: row.senderVendorId,
    body: row.body,
    attachments: row.attachments,
    createdAt: row.createdAt,
  };
}

function toConversation(
  row: ConversationRow,
  unreadCount?: number,
  counterpart?: CounterpartInfo,
): ConversationResponseDto {
  return {
    id: row.id,
    type: row.type,
    subject: row.subject,
    createdById: row.createdById,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    unreadCount,
    ...(counterpart
      ? {
          counterpartName: counterpart.counterpartName,
          counterpartKind: counterpart.counterpartKind,
          counterpartId: counterpart.counterpartId,
        }
      : {}),
  };
}

function displayName(user: { firstName?: string | null; lastName?: string | null } | undefined): string | null {
  if (!user?.firstName) return null;
  return `${user.firstName} ${user.lastName ?? ''}`.trim();
}

@Injectable()
export class MessagingService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly realtimeService: RealtimeService,
    private readonly notificationService: NotificationService,
  ) {}

  private async assertParticipant(userId: string, conversationId: string): Promise<void> {
    const participant = await this.prisma.conversationParticipant.findUnique({
      where: { conversationId_userId: { conversationId, userId } },
    });

    if (!participant) {
      throw new NotFoundException({ code: 'CONVERSATION_NOT_FOUND', message: 'The requested conversation was not found.' });
    }
  }

  private validateAttachments(userId: string, attachments?: string[]): void {
    if (!attachments) return;
    if (!Array.isArray(attachments)) {
      throw new BadRequestException({ code: 'BAD_REQUEST', message: 'Attachments must be an array of storage paths.' });
    }
    for (const path of attachments) {
      if (typeof path !== 'string' || path.includes('..') || !path.startsWith(`users/${userId}/`)) {
        throw new BadRequestException({ code: 'BAD_REQUEST', message: 'Attachment path is not accessible.' });
      }
    }
  }

  /**
   * Resolves a vendor id to the person who should receive the conversation:
   * the active owner when present, otherwise the earliest active member.
   */
  private async resolveVendorContact(
    vendorId: string,
  ): Promise<{ userId: string; vendorName: string }> {
    const vendor = await this.prisma.vendor.findFirst({
      where: { id: vendorId, status: 'ACTIVE' },
      select: { id: true, name: true },
    });
    if (!vendor) {
      throw new BadRequestException({ code: 'BAD_REQUEST', message: 'Vendor is not available.' });
    }

    const owner = await this.prisma.vendorMember.findFirst({
      where: {
        vendorId,
        status: 'ACTIVE',
        roles: { some: { vendorRole: { key: 'OWNER' } } },
      },
      select: { userId: true },
    });
    const member =
      owner ??
      (await this.prisma.vendorMember.findFirst({
        where: { vendorId, status: 'ACTIVE' },
        orderBy: { createdAt: 'asc' },
        select: { userId: true },
      }));

    if (!member) {
      throw new BadRequestException({
        code: 'BAD_REQUEST',
        message: 'Vendor has no available contact.',
      });
    }

    return { userId: member.userId, vendorName: vendor.name };
  }

  /** Returns an existing DIRECT thread between the two users, if any. */
  private async findDirectConversation(
    userId: string,
    otherUserId: string,
  ): Promise<ConversationRow | null> {
    const candidates = await this.prisma.conversation.findMany({
      where: {
        type: 'DIRECT',
        AND: [
          { participants: { some: { userId } } },
          { participants: { some: { userId: otherUserId } } },
        ],
      },
      include: { participants: { select: { userId: true } } },
      orderBy: { updatedAt: 'desc' },
    });
    const existing = candidates.find(
      (conversation) => conversation.participants.length === 2,
    );
    return existing ?? null;
  }

  /** Computes the other party's display name for each DIRECT conversation. */
  private async resolveCounterparts(
    viewerId: string,
    participantsByConversation: Map<string, { userId: string; vendorId: string | null }[]>,
  ): Promise<Map<string, CounterpartInfo>> {
    const result = new Map<string, CounterpartInfo>();
    const others: { conversationId: string; userId: string; vendorId: string | null }[] = [];

    for (const [conversationId, participants] of participantsByConversation) {
      const other = participants.filter((p) => p.userId !== viewerId);
      if (other.length === 1 && other[0]) {
        others.push({ conversationId, ...other[0] });
      }
    }

    const userIds = [...new Set(others.filter((o) => !o.vendorId).map((o) => o.userId))];
    const vendorIds = [...new Set(others.filter((o) => o.vendorId).map((o) => o.vendorId as string))];

    const [users, vendors] = await Promise.all([
      userIds.length
        ? this.prisma.user.findMany({
            where: { id: { in: userIds } },
            select: { id: true, firstName: true, lastName: true },
          })
        : Promise.resolve([]),
      vendorIds.length
        ? this.prisma.vendor.findMany({
            where: { id: { in: vendorIds } },
            select: { id: true, name: true },
          })
        : Promise.resolve([]),
    ]);

    for (const other of others) {
      if (other.vendorId) {
        const vendor = vendors.find((v) => v.id === other.vendorId);
        result.set(other.conversationId, {
          counterpartName: vendor?.name ?? null,
          counterpartKind: 'vendor',
          counterpartId: other.vendorId,
        });
      } else {
        const user = users.find((u) => u.id === other.userId);
        result.set(other.conversationId, {
          counterpartName: displayName(user),
          counterpartKind: 'user',
          counterpartId: other.userId,
        });
      }
    }

    return result;
  }

  async listContacts(userId: string): Promise<MessagingContactDto[]> {
    const memberships = await this.prisma.vendorMember.findMany({
      where: { userId, status: 'ACTIVE' },
      select: { vendorId: true },
    });
    const ownVendorIds = memberships.map((m) => m.vendorId);

    const [vendors, orders] = await Promise.all([
      this.prisma.vendor.findMany({
        where: {
          status: 'ACTIVE',
          ...(ownVendorIds.length ? { id: { notIn: ownVendorIds } } : {}),
        },
        select: { id: true, name: true, description: true },
        orderBy: { name: 'asc' },
        take: 100,
      }),
      ownVendorIds.length
        ? this.prisma.order.findMany({
            where: { items: { some: { vendorId: { in: ownVendorIds } } } },
            select: {
              userId: true,
              user: { select: { id: true, firstName: true, lastName: true } },
            },
            distinct: ['userId'],
            orderBy: { userId: 'asc' },
            take: 100,
          })
        : Promise.resolve([]),
    ]);

    const contacts: MessagingContactDto[] = [];
    for (const vendor of vendors) {
      contacts.push({
        key: `vendor:${vendor.id}`,
        kind: 'vendor',
        name: vendor.name,
        subtitle: vendor.description ?? null,
        vendorId: vendor.id,
        userId: null,
      });
    }
    for (const order of orders) {
      if (order.userId === userId) continue;
      contacts.push({
        key: `user:${order.user.id}`,
        kind: 'customer',
        name: displayName(order.user) ?? 'Customer',
        subtitle: null,
        vendorId: null,
        userId: order.user.id,
      });
    }
    return contacts;
  }

  async createConversation(userId: string, dto: CreateConversationDto): Promise<ConversationResponseDto> {
    const resolved: { userId: string; vendorId?: string; vendorName?: string }[] = [];

    for (const participant of dto.participants ?? []) {
      if (participant.userId) {
        resolved.push({
          userId: participant.userId,
          ...(participant.vendorId ? { vendorId: participant.vendorId } : {}),
        });
        continue;
      }
      if (!participant.vendorId) {
        throw new BadRequestException({
          code: 'BAD_REQUEST',
          message: 'Each participant requires a userId or a vendorId.',
        });
      }
      const contact = await this.resolveVendorContact(participant.vendorId);
      resolved.push({ userId: contact.userId, vendorId: participant.vendorId, vendorName: contact.vendorName });
    }

    const participantIds = resolved.map((p) => p.userId);
    if (participantIds.includes(userId)) {
      throw new BadRequestException({ code: 'BAD_REQUEST', message: 'Creator is already included in participants.' });
    }

    const unique = new Set(participantIds);
    if (unique.size !== participantIds.length) {
      throw new BadRequestException({ code: 'BAD_REQUEST', message: 'Duplicate participants are not allowed.' });
    }

    // Validate users exist
    const users = await this.prisma.user.findMany({
      where: { id: { in: [userId, ...participantIds] } },
      select: { id: true, firstName: true, lastName: true },
    });
    if (users.length !== participantIds.length + 1) {
      throw new BadRequestException({ code: 'BAD_REQUEST', message: 'One or more participants do not exist.' });
    }

    // Validate vendor membership for any supplied vendor context.
    for (const participant of resolved) {
      if (participant.vendorId) {
        const membership = await this.prisma.vendorMember.findFirst({
          where: { vendorId: participant.vendorId, userId: participant.userId, status: 'ACTIVE' },
          select: { id: true },
        });
        if (!membership) {
          throw new BadRequestException({ code: 'BAD_REQUEST', message: 'Participant is not an active member of the specified vendor.' });
        }
      }
    }

    const type = dto.type ?? 'DIRECT';
    if (type === 'DIRECT' && participantIds.length !== 1) {
      throw new BadRequestException({ code: 'BAD_REQUEST', message: 'Direct conversations require exactly one other participant.' });
    }

    const target = resolved[0];
    let counterpart: CounterpartInfo | undefined;
    if (type === 'DIRECT' && target) {
      if (target.vendorName) {
        counterpart = {
          counterpartName: target.vendorName,
          counterpartKind: 'vendor',
          counterpartId: target.vendorId ?? null,
        };
      } else {
        const targetUser = users.find((u) => u.id === target.userId);
        counterpart = {
          counterpartName: displayName(targetUser),
          counterpartKind: target.vendorId ? 'vendor' : 'user',
          counterpartId: target.vendorId ?? target.userId,
        };
      }
    }

    if (type === 'DIRECT' && participantIds[0]) {
      const existing = await this.findDirectConversation(userId, participantIds[0]);
      if (existing) {
        return toConversation(existing, undefined, counterpart);
      }
    }

    const conversation = await this.prisma.conversation.create({
      data: {
        type,
        subject: dto.subject ?? null,
        createdById: userId,
        participants: {
          create: [
            { userId, vendorId: null },
            ...resolved.map((p) => ({ userId: p.userId, vendorId: p.vendorId ?? null })),
          ],
        },
      },
    });

    return toConversation(conversation, undefined, counterpart);
  }

  async listConversations(userId: string): Promise<ConversationResponseDto[]> {
    const participants = await this.prisma.conversationParticipant.findMany({
      where: { userId },
      select: { conversationId: true, lastReadAt: true },
    });

    const conversationIds = participants.map((p) => p.conversationId);
    if (conversationIds.length === 0) return [];

    const conversations = await this.prisma.conversation.findMany({
      where: { id: { in: conversationIds } },
      orderBy: [{ updatedAt: 'desc' }],
    });

    const allParticipants = await this.prisma.conversationParticipant.findMany({
      where: { conversationId: { in: conversationIds } },
      select: { conversationId: true, userId: true, vendorId: true },
    });
    const byConversation = new Map<string, { userId: string; vendorId: string | null }[]>();
    for (const participant of allParticipants) {
      const list = byConversation.get(participant.conversationId) ?? [];
      list.push({ userId: participant.userId, vendorId: participant.vendorId });
      byConversation.set(participant.conversationId, list);
    }
    const counterparts = await this.resolveCounterparts(userId, byConversation);

    // unread counts
    const result: ConversationResponseDto[] = [];
    for (const conv of conversations) {
      const part = participants.find((p) => p.conversationId === conv.id);
      const lastReadAt = part?.lastReadAt ?? new Date(0);
      const unread = await this.prisma.message.count({
        where: {
          conversationId: conv.id,
          createdAt: { gt: lastReadAt },
          senderUserId: { not: userId },
        },
      });
      result.push(toConversation(conv, unread, counterparts.get(conv.id)));
    }

    return result;
  }

  async getConversation(userId: string, conversationId: string): Promise<{ conversation: ConversationResponseDto; participants: ParticipantResponseDto[] }> {
    await this.assertParticipant(userId, conversationId);

    const conversation = await this.prisma.conversation.findUnique({ where: { id: conversationId } });
    if (!conversation) {
      throw new NotFoundException({ code: 'CONVERSATION_NOT_FOUND', message: 'The requested conversation was not found.' });
    }

    const participants = await this.prisma.conversationParticipant.findMany({
      where: { conversationId },
    });

    const counterparts = await this.resolveCounterparts(
      userId,
      new Map([[conversationId, participants.map((p) => ({ userId: p.userId, vendorId: p.vendorId }))]]),
    );

    return {
      conversation: toConversation(conversation, undefined, counterparts.get(conversationId)),
      participants: participants.map((p) => toParticipant(p)),
    };
  }

  async listMessages(
    userId: string,
    conversationId: string,
    cursor?: string,
    limit = 50,
  ): Promise<{ messages: MessageResponseDto[]; nextCursor: string | null }> {
    await this.assertParticipant(userId, conversationId);

    const take = Math.min(Math.max(limit, 1), 100);
    const where: Record<string, unknown> = { conversationId };
    if (cursor) {
      const cursorMsg = await this.prisma.message.findUnique({ where: { id: cursor } });
      if (cursorMsg) {
        where.createdAt = { lt: cursorMsg.createdAt };
      }
    }

    const rows = await this.prisma.message.findMany({
      where,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: take + 1,
    });

    const hasMore = rows.length > take;
    const page = hasMore ? rows.slice(0, take) : rows;
    page.reverse();

    // Actually cursor should be oldest in page? We'll set to first (oldest) id for next older page.
    // Keep simple: nextCursor = hasMore ? page[0].id : null (oldest fetched)
    return {
      messages: page.map((m) => toMessage(m)),
      nextCursor: hasMore ? page[0].id : null,
    };
  }

  async sendMessage(userId: string, conversationId: string, dto: SendMessageDto, vendorId?: string): Promise<MessageResponseDto> {
    await this.assertParticipant(userId, conversationId);

    if (!dto.body && (!dto.attachments || dto.attachments.length === 0)) {
      throw new BadRequestException({ code: 'BAD_REQUEST', message: 'Message body or attachments are required.' });
    }

    this.validateAttachments(userId, dto.attachments);

    const message = await this.prisma.message.create({
      data: {
        conversationId,
        senderUserId: userId,
        senderVendorId: vendorId ?? null,
        body: dto.body ?? null,
        attachments: dto.attachments === undefined ? undefined : (dto.attachments as never),
      },
    });

    await this.prisma.conversation.update({
      where: { id: conversationId },
      data: { updatedAt: new Date() },
    });

    // Notify other participants
    const participants = await this.prisma.conversationParticipant.findMany({
      where: { conversationId },
    });

    for (const p of participants) {
      if (p.userId === userId) continue;
      try {
        await this.notificationService.create({
          userId: p.userId,
          type: 'message.new',
          title: 'New message',
          body: dto.body ?? 'You have a new message',
          data: { conversationId, messageId: message.id },
        });
      } catch {
        // best-effort
      }
      void this.realtimeService.notifyUser(p.userId, 'message.new', {
        conversationId,
        messageId: message.id,
      });
    }

    void this.realtimeService.publish(`conversation:${conversationId}`, 'message.created', toMessage(message));

    return toMessage(message);
  }

  async markRead(userId: string, conversationId: string): Promise<void> {
    await this.assertParticipant(userId, conversationId);

    await this.prisma.conversationParticipant.update({
      where: { conversationId_userId: { conversationId, userId } },
      data: { lastReadAt: new Date() },
    });
  }

  async getParticipants(userId: string, conversationId: string): Promise<ParticipantResponseDto[]> {
    await this.assertParticipant(userId, conversationId);

    const participants = await this.prisma.conversationParticipant.findMany({ where: { conversationId } });
    return participants.map((p) => toParticipant(p));
  }
}