import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { BadRequestException, ServiceUnavailableException } from '@nestjs/common';
import { StorageService } from './storage.service.js';

const USER_ID = '11111111-1111-4111-8111-111111111111';
const BUCKET = 'test-bucket';

const PNG_BYTES = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00]);
const file = {
  buffer: PNG_BYTES,
  size: PNG_BYTES.length,
  mimetype: 'image/png',
  originalname: 'photo.png',
};

let fakeClient: any;

vi.mock('@supabase/supabase-js', () => ({
  createClient: vi.fn(() => fakeClient),
}));

function setEnv(configured: boolean): void {
  if (configured) {
    process.env.SUPABASE_URL = 'https://test.supabase.co';
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'service-role-key';
    process.env.SUPABASE_STORAGE_BUCKET = BUCKET;
  } else {
    delete process.env.SUPABASE_URL;
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    delete process.env.SUPABASE_STORAGE_BUCKET;
  }
}

describe('StorageService', () => {
  beforeEach(() => {
    const storage = {
      upload: vi.fn(async () => ({ error: null })),
      createSignedUrl: vi.fn(async () => ({
        error: null,
        data: { signedUrl: 'https://supabase.test/signed/abc' },
      })),
      remove: vi.fn(async () => ({ error: null })),
      list: vi.fn(async () => ({
        error: null,
        data: [
          {
            name: '01900000-0000-7000-8000-000000000001-invoice.pdf',
            id: 'obj-1',
            updated_at: '2026-12-30T18:00:00.000Z',
            metadata: { size: 2048, mimetype: 'application/pdf' },
          },
          { name: 'folder-placeholder', id: null, metadata: null },
        ],
      })),
    };
    fakeClient = {
      storage: {
        from: vi.fn(() => storage),
      },
    };
    setEnv(true);
  });

  afterEach(() => {
    vi.clearAllMocks();
    setEnv(false);
  });

  it('uploads a file under a user-scoped path and returns it', async () => {
    const service = new StorageService();
    const result = await service.upload(USER_ID, file);
    expect(result.path.startsWith(`users/${USER_ID}/`)).toBe(true);
    expect(fakeClient.storage.from).toHaveBeenCalledWith(BUCKET);
    expect(fakeClient.storage.from().upload).toHaveBeenCalledWith(result.path, file.buffer, {
      contentType: 'image/png',
      upsert: false,
    });
  });

  it('rejects a missing file', async () => {
    const service = new StorageService();
    await expect(
      service.upload(USER_ID, { buffer: undefined, size: 0, mimetype: 'image/png' }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('rejects a file exceeding the size limit', async () => {
    const service = new StorageService();
    await expect(
      service.upload(USER_ID, { ...file, size: 11 * 1024 * 1024 }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('rejects a disallowed mime type', async () => {
    const service = new StorageService();
    await expect(
      service.upload(USER_ID, { ...file, mimetype: 'application/x-msdownload' }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('rejects a file whose bytes do not match the declared type', async () => {
    const service = new StorageService();
    await expect(
      service.upload(USER_ID, {
        ...file,
        buffer: Buffer.from('<svg onload="alert(1)"></svg>'),
        size: 28,
        mimetype: 'image/png',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      service.upload(USER_ID, {
        ...file,
        buffer: Buffer.from('not a pdf'),
        size: 9,
        mimetype: 'application/pdf',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('accepts valid PDF, JPEG, WebP and text signatures', async () => {
    const service = new StorageService();
    const cases = [
      { buffer: Buffer.from('%PDF-1.7\n'), mimetype: 'application/pdf' },
      { buffer: Buffer.from([0xff, 0xd8, 0xff, 0xe0]), mimetype: 'image/jpeg' },
      { buffer: Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(4), Buffer.from('WEBP')]), mimetype: 'image/webp' },
      { buffer: Buffer.from('plain text'), mimetype: 'text/plain' },
    ];
    for (const item of cases) {
      await expect(
        service.upload(USER_ID, { ...item, size: item.buffer.length, originalname: 'file' }),
      ).resolves.toHaveProperty('path');
    }
  });

  it('creates a signed URL for a user-owned path', async () => {
    const service = new StorageService();
    const path = `users/${USER_ID}/doc.pdf`;
    const result = await service.createSignedUrl(USER_ID, path);
    expect(result.url).toBe('https://supabase.test/signed/abc');
    expect(fakeClient.storage.from().createSignedUrl).toHaveBeenCalledWith(path, 300);
  });

  it('rejects a path outside the user prefix (path traversal)', async () => {
    const service = new StorageService();
    await expect(service.createSignedUrl(USER_ID, 'users/other/secret.pdf')).rejects.toBeInstanceOf(
      BadRequestException,
    );
    await expect(
      service.createSignedUrl(USER_ID, `users/${USER_ID}/../../../etc/passwd`),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('rejects an expiry outside the allowed range', async () => {
    const service = new StorageService();
    await expect(
      service.createSignedUrl(USER_ID, `users/${USER_ID}/a.txt`, 30),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      service.createSignedUrl(USER_ID, `users/${USER_ID}/a.txt`, 99999),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('removes a user-owned file', async () => {
    const service = new StorageService();
    const path = `users/${USER_ID}/a.txt`;
    await service.remove(USER_ID, path);
    expect(fakeClient.storage.from().remove).toHaveBeenCalledWith([path]);
  });

  it('rejects removal of another user file', async () => {
    const service = new StorageService();
    await expect(service.remove(USER_ID, 'users/other/secret.pdf')).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });

  it('lists user files with clean display names and skips folders', async () => {
    const service = new StorageService();
    const files = await service.listFiles(USER_ID);
    expect(fakeClient.storage.from().list).toHaveBeenCalledWith(`users/${USER_ID}/`, {
      limit: 100,
      offset: 0,
      sortBy: { column: 'updated_at', order: 'desc' },
    });
    expect(files).toEqual([
      {
        path: `users/${USER_ID}/01900000-0000-7000-8000-000000000001-invoice.pdf`,
        name: 'invoice.pdf',
        size: 2048,
        mimetype: 'application/pdf',
        updatedAt: '2026-12-30T18:00:00.000Z',
      },
    ]);
  });

  it('throws ServiceUnavailable when Supabase is not configured', async () => {
    setEnv(false);
    const service = new StorageService();
    await expect(service.upload(USER_ID, file)).rejects.toBeInstanceOf(ServiceUnavailableException);
  });
});
