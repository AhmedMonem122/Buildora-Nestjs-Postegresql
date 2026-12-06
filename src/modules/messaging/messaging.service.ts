import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import type { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { EmailService } from '../../infrastructure/email/email.service.js';
import { RealtimeService } from '../realtime/realtime.service.js';
import { NotificationService } from '../notifications/notification.service.js';
import type { CreateConversationDto } from './dto/create-conversation.dto.js';
import type { SendMessageDto } from './dto/send-message.dto.js';
import type { ConversationResponseDto } from './dto/conversation-response.dto.js';
import type { MessageResponseDto } from './dto/message-response.dto.js';
import type { ParticipantResponseDto } from './dto/participant-response.dto.js';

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

function toConversation(row: ConversationRow, unreadCount?: number): ConversationResponseDto {
  return {
    id: row.id,
    type: row.type,
    subject: row.subject,
    createdById: row.createdById,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    unreadCount,
  };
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

  async createConversation(userId: string, dto: CreateConversationDto): Promise<ConversationResponseDto> {
    const participantIds = (dto.participants ?? []).map((p) => p.userId);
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
      select: { id: true },
    });
    if (users.length !== participantIds.length + 1) {
      throw new BadRequestException({ code: 'BAD_REQUEST', message: 'One or more participants do not exist.' });
    }

    // Validate vendor membership for any supplied vendor context.
    for (const participant of dto.participants ?? []) {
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

    const conversation = await this.prisma.conversation.create({
      data: {
        type,
        subject: dto.subject ?? null,
        createdById: userId,
        participants: {
          create: [
            { userId, vendorId: null },
            ...dto.participants.map((p) => ({ userId: p.userId, vendorId: p.vendorId ?? null })),
          ],
        },
      },
    });

    return toConversation(conversation as unknown as ConversationRow);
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
      result.push(toConversation(conv as unknown as ConversationRow, unread));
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

    return {
      conversation: toConversation(conversation as unknown as ConversationRow),
      participants: participants.map((p) => toParticipant(p as unknown as ParticipantRow)),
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
    const where: any = { conversationId };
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

    const nextCursor = hasMore && page.length > 0 ? page[0].id : null;
    // Actually cursor should be oldest in page? We'll set to first (oldest) id for next older page.
    // Keep simple: nextCursor = hasMore ? page[0].id : null (oldest fetched)
    return {
      messages: page.map((m) => toMessage(m as unknown as MessageRow)),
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
        attachments: dto.attachments === undefined ? undefined : (dto.attachments as any),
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

    void this.realtimeService.publish(`conversation:${conversationId}`, 'message.created', toMessage(message as unknown as MessageRow));

    return toMessage(message as unknown as MessageRow);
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
    return participants.map((p) => toParticipant(p as unknown as ParticipantRow));
  }
}