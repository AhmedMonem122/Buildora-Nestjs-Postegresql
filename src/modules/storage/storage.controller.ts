import {
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Query,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import type { AuthenticatedUser } from '../../common/auth/authenticated-user.interface.js';
import { CurrentUser } from '../../common/auth/current-user.decorator.js';
import { MAX_STORAGE_FILE_SIZE, StorageService } from './storage.service.js';
import { StorageFileDto } from './dto/storage-file.dto.js';

@ApiTags('Storage')
@ApiBearerAuth()
@Controller('storage')
export class StorageController {
  constructor(private readonly service: StorageService) {}

  @Post('upload')
  @UseInterceptors(
    FileInterceptor('file', {
      // Reject oversized or multipart-flooding payloads before buffering them in memory.
      limits: { fileSize: MAX_STORAGE_FILE_SIZE, files: 1, fields: 5, parts: 10 },
    }),
  )
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Upload a file (private, user-scoped)' })
  @ApiCreatedResponse({ description: 'Storage path of the uploaded file' })
  async upload(
    @CurrentUser() user: AuthenticatedUser,
    @UploadedFile() file: unknown,
  ): Promise<{ path: string }> {
    return this.service.upload(
      user.userId,
      file as { buffer?: Buffer; size: number; mimetype: string; originalname?: string },
    );
  }

  @Get('files')
  @ApiOperation({ summary: 'List the files owned by the authenticated user' })
  @ApiOkResponse({ type: StorageFileDto, isArray: true })
  async files(@CurrentUser() user: AuthenticatedUser): Promise<StorageFileDto[]> {
    return this.service.listFiles(user.userId);
  }

  @Get('signed-url')
  @ApiOperation({ summary: 'Create a signed download URL' })
  @ApiOkResponse({ description: 'Signed URL' })
  async signedUrl(
    @CurrentUser() user: AuthenticatedUser,
    @Query('path') path: string,
  ): Promise<{ url: string }> {
    return this.service.createSignedUrl(user.userId, path);
  }

  @Delete()
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete a file' })
  async remove(
    @CurrentUser() user: AuthenticatedUser,
    @Query('path') path: string,
  ): Promise<void> {
    return this.service.remove(user.userId, path);
  }
}