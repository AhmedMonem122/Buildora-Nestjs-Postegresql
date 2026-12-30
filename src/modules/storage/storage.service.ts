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
      list: (
        path: string,
        options?: {
          limit?: number;
          offset?: number;
          sortBy?: { column: string; order: 'asc' | 'desc' };
        },
      ) => Promise<{
        error?: { message: string } | null;
        data?: Array<{
          name: string;
          id?: string | null;
          updated_at?: string | null;
          created_at?: string | null;
          metadata?: { size?: number; mimetype?: string } | null;
        }> | null;
      }>;
    };
  };
};

/** A file owned by the user, as listed from Supabase Storage. */
export interface StorageFile {
  path: string;
  name: string;
  size: number;
  mimetype: string | null;
  updatedAt: string | null;
}

/** True when `value` is a storage path inside the given user's own prefix. */
export function isUserStoragePath(userId: string, value: string): boolean {
  return value.startsWith(`users/${userId}/`) && !value.includes('..');
}

const UPLOAD_NAME_PREFIX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}-/i;

export const MAX_STORAGE_FILE_SIZE = 10 * 1024 * 1024;
const ALLOWED_MIME = new Set<string>([
  'application/pdf',
  'image/png',
  'image/jpeg',
  'image/webp',
  'text/plain',
]);

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

/**
 * The multipart Content-Type is client-controlled, so the declared MIME type
 * alone is not trusted: the leading bytes must match the claimed format.
 * This blocks HTML/SVG/script payloads disguised as images or PDFs.
 */
function hasValidSignature(buffer: Buffer, mimetype: string): boolean {
  switch (mimetype) {
    case 'application/pdf':
      return buffer.subarray(0, 5).toString('latin1') === '%PDF-';
    case 'image/png':
      return buffer.length >= PNG_SIGNATURE.length && buffer.subarray(0, 8).equals(PNG_SIGNATURE);
    case 'image/jpeg':
      return (
        buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff
      );
    case 'image/webp':
      return (
        buffer.length >= 12 &&
        buffer.subarray(0, 4).toString('latin1') === 'RIFF' &&
        buffer.subarray(8, 12).toString('latin1') === 'WEBP'
      );
    case 'text/plain':
      return !buffer.includes(0);
    default:
      return false;
  }
}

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
    if (file.size > MAX_STORAGE_FILE_SIZE || file.buffer.length > MAX_STORAGE_FILE_SIZE) {
      throw new BadRequestException({ code: 'PAYLOAD_TOO_LARGE', message: 'File exceeds the maximum size.' });
    }
    if (!ALLOWED_MIME.has(file.mimetype)) {
      throw new BadRequestException({ code: 'BAD_REQUEST', message: 'File type is not allowed.' });
    }
    if (!hasValidSignature(file.buffer, file.mimetype)) {
      throw new BadRequestException({
        code: 'BAD_REQUEST',
        message: 'File content does not match its declared type.',
      });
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

  /**
   * Lists the user's uploaded objects so the UI can show the real, persisted
   * inventory instead of a per-tab list. Folder placeholders (no id) are skipped.
   */
  async listFiles(userId: string): Promise<StorageFile[]> {
    const client = this.ensureClient();
    const prefix = this.userPrefix(userId);

    const result = await client.storage.from(this.bucket).list(prefix, {
      limit: 100,
      offset: 0,
      sortBy: { column: 'updated_at', order: 'desc' },
    });

    if (result.error) {
      throw new BadRequestException({ code: 'BAD_REQUEST', message: result.error.message });
    }

    return (result.data ?? [])
      .filter((item) => Boolean(item.id))
      .map((item) => ({
        path: prefix + item.name,
        name: item.name.replace(UPLOAD_NAME_PREFIX, '') || item.name,
        size: item.metadata?.size ?? 0,
        mimetype: item.metadata?.mimetype ?? null,
        updatedAt: item.updated_at ?? null,
      }));
  }
}