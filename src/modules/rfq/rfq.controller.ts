import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import type { AuthenticatedUser } from '../../common/auth/authenticated-user.interface.js';
import { CurrentUser } from '../../common/auth/current-user.decorator.js';
import { RfqService } from './rfq.service.js';
import { CreateRfqDto } from './dto/create-rfq.dto.js';
import { SubmitQuoteDto } from './dto/submit-quote.dto.js';

@ApiTags('RFQ')
@ApiBearerAuth()
@Controller('rfq')
export class RfqController {
  constructor(private readonly service: RfqService) {}

  @Post('requests')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Create an RFQ request' })
  @ApiCreatedResponse({ description: 'Created RFQ' })
  async create(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateRfqDto,
  ): Promise<{ id: string; status: string }> {
    return this.service.createRequest(user.userId, dto);
  }

  @Get('requests')
  @ApiOperation({ summary: 'List my RFQ requests' })
  @ApiOkResponse({ description: 'RFQ requests' })
  async list(@CurrentUser() user: AuthenticatedUser): Promise<unknown[]> {
    return this.service.listRequests(user.userId);
  }

  @Get('requests/:id')
  @ApiOperation({ summary: 'Get an RFQ request' })
  @ApiOkResponse({ description: 'RFQ request' })
  async get(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe({ version: 7 })) id: string,
  ): Promise<unknown> {
    return this.service.getRequest(user.userId, id);
  }

  @Post('requests/:id/quotes')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Submit a quote for an RFQ' })
  @ApiCreatedResponse({ description: 'Created quote' })
  async submitQuote(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe({ version: 7 })) id: string,
    @Body() dto: SubmitQuoteDto,
  ): Promise<{ id: string }> {
    return this.service.submitQuote(user.userId, id, dto);
  }

  @Patch('requests/:id/quotes/:quoteId/accept')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Accept a quote' })
  async accept(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe({ version: 7 })) id: string,
    @Param('quoteId', new ParseUUIDPipe({ version: 7 })) quoteId: string,
  ): Promise<void> {
    return this.service.acceptQuote(user.userId, id, quoteId);
  }

  @Patch('requests/:id/close')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Close/cancel an RFQ request' })
  async close(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe({ version: 7 })) id: string,
  ): Promise<void> {
    return this.service.closeRequest(user.userId, id);
  }
}