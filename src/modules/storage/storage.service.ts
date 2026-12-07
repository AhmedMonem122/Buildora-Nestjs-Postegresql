import { BadRequestException, Injectable, ServiceUnavailableException } from '@nestjs/common';
import { createClient } from '@supabase/supabase-js';
import { randomUUID } from 'node:crypto';

type SupabaseStorageClient = {
  storage: {
    from: (bucket: string) => {
      upload: (
        path: string,
        body: unknown,
        options: { contentType?: string; upsert?: boolean },
      ) => Promise<{ error?: { message: string } | null }>;
      createSignedUrl: (
        path: string,
        expiresInSeconds: number,
      ) => Promise<{ error?: { message: string } | null; data?: { signedUrl?: string } | null }>;
      remove: (paths: string[]) => Promise<{ error?: { message: string } | null }>;
    };
  };
};

const MAX_FILE_SIZE = 10 * 1024 * 1024;
const ALLOWED_MIME = new Set<string>([
  'application/pdf',
  'image/png',
  'image/jpeg',
  'image/webp',
  'text/plain',
]);

@Injectable()
export class StorageService {
  private readonly client: SupabaseStorageClient | null;
  private readonly bucket: string;

  constructor() {
    const url = process.env.SUPABASE_URL;
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
    this.bucket = process.env.SUPABASE_STORAGE_BUCKET ?? 'private';
    this.client = url && key ? (createClient(url, key) as unknown as SupabaseStorageClient) : null;
  }

  private ensureClient(): SupabaseStorageClient {
    if (!this.client) {
      throw new ServiceUnavailableException({
        code: 'SERVICE_UNAVAILABLE',
        message: 'Supabase storage is not configured.',
      });
    }
    return this.client;
  }

  private userPrefix(userId: string): string {
    return 'users/' + userId + '/';
  }

  private assertOwnership(userId: string, storagePath: string): void {
    const prefix = this.userPrefix(userId);
    if (!storagePath.startsWith(prefix) || storagePath.indexOf('..') !== -1) {
      throw new BadRequestException({
        code: 'BAD_REQUEST',
        message: 'The requested storage path is not accessible.',
      });
    }
  }

  async upload(userId: string, file: { buffer?: Buffer; size: number; mimetype: string; originalname?: string }): Promise<{ path: string }> {
    if (!file || !file.buffer) {
      throw new BadRequestException({ code: 'BAD_REQUEST', message: 'A file is required.' });
    }
    if (file.size > MAX_FILE_SIZE) {
      throw new BadRequestException({ code: 'PAYLOAD_TOO_LARGE', message: 'File exceeds the maximum size.' });
    }
    if (!ALLOWED_MIME.has(file.mimetype)) {
      throw new BadRequestException({ code: 'BAD_REQUEST', message: 'File type is not allowed.' });
    }

    const client = this.ensureClient();
    const safeName = String(file.originalname ?? 'file').replace(/[^a-zA-Z0-9._-]/g, '_');
    const storagePath = this.userPrefix(userId) + randomUUID() + '-' + safeName;

    const result = await client.storage.from(this.bucket).upload(storagePath, file.buffer, {
      contentType: file.mimetype,
      upsert: false,
    });

    if (result.error) {
      throw new BadRequestException({ code: 'BAD_REQUEST', message: result.error.message });
    }

    return { path: storagePath };
  }

  async createSignedUrl(userId: string, storagePath: string, expiresInSeconds: number = 300): Promise<{ url: string }> {
    if (!Number.isFinite(expiresInSeconds) || expiresInSeconds < 60 || expiresInSeconds > 3600) {
      throw new BadRequestException({ code: 'BAD_REQUEST', message: 'Signed URL expiry must be between 60 and 3600 seconds.' });
    }
    this.assertOwnership(userId, storagePath);
    const client = this.ensureClient();

    const result = await client.storage.from(this.bucket).createSignedUrl(storagePath, expiresInSeconds);
    if (result.error || !result.data || !result.data.signedUrl) {
      throw new BadRequestException({
        code: 'BAD_REQUEST',
        message: (result.error && result.error.message) || 'Unable to create signed URL.',
      });
    }

    return { url: result.data.signedUrl };
  }

  async remove(userId: string, storagePath: string): Promise<void> {
    this.assertOwnership(userId, storagePath);
    const client = this.ensureClient();

    const result = await client.storage.from(this.bucket).remove([storagePath]);
    if (result.error) {
      throw new BadRequestException({ code: 'BAD_REQUEST', message: result.error.message });
    }
  }
}