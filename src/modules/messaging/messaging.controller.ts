import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiQuery,
  ApiTags,
} from '@nestjs/swagger';
import type { AuthenticatedUser } from '../../common/auth/authenticated-user.interface.js';
import { CurrentUser } from '../../common/auth/current-user.decorator.js';
import { MessagingService } from './messaging.service.js';
import { CreateConversationDto } from './dto/create-conversation.dto.js';
import { SendMessageDto } from './dto/send-message.dto.js';
import { ConversationResponseDto } from './dto/conversation-response.dto.js';
import { MessageResponseDto } from './dto/message-response.dto.js';
import { ParticipantResponseDto } from './dto/participant-response.dto.js';
import { MessagingContactDto } from './dto/messaging-contact.dto.js';

@ApiTags('Messaging')
@ApiBearerAuth()
@Controller('conversations')
export class MessagingController {
  constructor(private readonly service: MessagingService) {}

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Create a conversation' })
  @ApiCreatedResponse({ type: ConversationResponseDto })
  async create(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateConversationDto,
  ): Promise<ConversationResponseDto> {
    return this.service.createConversation(user.userId, dto);
  }

  @Get()
  @ApiOperation({ summary: 'List conversations for current user' })
  @ApiOkResponse({ type: ConversationResponseDto, isArray: true })
  async list(@CurrentUser() user: AuthenticatedUser): Promise<ConversationResponseDto[]> {
    return this.service.listConversations(user.userId);
  }

  @Get('contacts')
  @ApiOperation({
    summary: 'List messageable contacts (vendors and, for vendors, their customers)',
  })
  @ApiOkResponse({ type: MessagingContactDto, isArray: true })
  async contacts(@CurrentUser() user: AuthenticatedUser): Promise<MessagingContactDto[]> {
    return this.service.listContacts(user.userId);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get a conversation' })
  @ApiOkResponse({ description: 'Conversation and participants' })
  async get(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe({ version: 7 })) id: string,
  ): Promise<{ conversation: ConversationResponseDto; participants: ParticipantResponseDto[] }> {
    return this.service.getConversation(user.userId, id);
  }

  @Get(':id/messages')
  @ApiOperation({ summary: 'List messages (paginated)' })
  @ApiQuery({ name: 'cursor', required: false })
  @ApiQuery({ name: 'limit', required: false, type: Number })
  @ApiOkResponse({ type: MessageResponseDto, isArray: true })
  async messages(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe({ version: 7 })) id: string,
    @Query('cursor') cursor?: string,
    @Query('limit') limit?: string,
  ): Promise<{ messages: MessageResponseDto[]; nextCursor: string | null }> {
    return this.service.listMessages(user.userId, id, cursor, limit ? Number(limit) : undefined);
  }

  @Post(':id/messages')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Send a message' })
  @ApiCreatedResponse({ type: MessageResponseDto })
  async send(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe({ version: 7 })) id: string,
    @Body() dto: SendMessageDto,
  ): Promise<MessageResponseDto> {
    return this.service.sendMessage(user.userId, id, dto);
  }

  @Post(':id/read')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Mark conversation as read' })
  async read(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe({ version: 7 })) id: string,
  ): Promise<void> {
    return this.service.markRead(user.userId, id);
  }

  @Get(':id/participants')
  @ApiOperation({ summary: 'List participants' })
  @ApiOkResponse({ type: ParticipantResponseDto, isArray: true })
  async participants(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe({ version: 7 })) id: string,
  ): Promise<ParticipantResponseDto[]> {
    return this.service.getParticipants(user.userId, id);
  }
}