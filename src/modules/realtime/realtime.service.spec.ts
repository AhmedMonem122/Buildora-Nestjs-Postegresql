import { beforeEach, describe, expect, it, vi } from 'vitest';
import { RealtimeService } from './realtime.service.js';
import { createClient } from '@supabase/supabase-js';

const userId = '01927a8a-8f7d-7d1a-8f7d-8f7d8f7d8f7d';
const channel = 'user:01927a8a-8f7d-7d1a-8f7d-8f7d8f7d8f7d';
const event = 'notification.created';
const payload = { id: 'n1', title: 'Hello' };

const hoisted = vi.hoisted(() => ({
  mockChannel: {
    httpSend: vi.fn().mockResolvedValue({ success: true }),
    send: vi.fn().mockResolvedValue(undefined),
  },
  mockClient: {
    channel: vi.fn().mockReturnValue(undefined as unknown as {
      httpSend: ReturnType<typeof vi.fn>;
      send: ReturnType<typeof vi.fn>;
    }),
    removeChannel: vi.fn(),
  },
}));

hoisted.mockClient.channel.mockReturnValue(hoisted.mockChannel);

vi.mock('@supabase/supabase-js', () => ({
  createClient: vi.fn().mockReturnValue(hoisted.mockClient),
}));

function setEnv(url: string | undefined, key: string | undefined): void {
  if (url === undefined) {
    delete process.env.SUPABASE_URL;
  } else {
    process.env.SUPABASE_URL = url;
  }
  if (key === undefined) {
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;
  } else {
    process.env.SUPABASE_SERVICE_ROLE_KEY = key;
  }
}

describe('RealtimeService', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    hoisted.mockClient.channel.mockReturnValue(hoisted.mockChannel);
    hoisted.mockChannel.httpSend.mockResolvedValue({ success: true });
    setEnv(undefined, undefined);
  });

  it('publish returns early when no Supabase client is configured', async () => {
    const service = new RealtimeService();

    await expect(service.publish(channel, event, payload)).resolves.toBeUndefined();
    expect(createClient).not.toHaveBeenCalled();
  });

  it('publish broadcasts over the REST endpoint when a client is configured', async () => {
    setEnv('https://example.supabase.co', 'service-role-key');
    const service = new RealtimeService();

    await service.publish(channel, event, payload);

    expect(createClient).toHaveBeenCalledWith(
      'https://example.supabase.co',
      'service-role-key',
    );
    expect(hoisted.mockClient.channel).toHaveBeenCalledWith(channel);
    expect(hoisted.mockChannel.httpSend).toHaveBeenCalledWith(event, payload);
    expect(hoisted.mockClient.removeChannel).toHaveBeenCalledWith(hoisted.mockChannel);
  });

  it('publish swallows client errors (best-effort, never throws)', async () => {
    hoisted.mockChannel.httpSend.mockRejectedValueOnce(new Error('broadcast failed'));
    setEnv('https://example.supabase.co', 'service-role-key');
    const service = new RealtimeService();

    await expect(service.publish(channel, event, payload)).resolves.toBeUndefined();
    expect(hoisted.mockClient.removeChannel).toHaveBeenCalledWith(hoisted.mockChannel);
  });

  it('notifyUser delegates to publish with a user-scoped channel', async () => {
    setEnv('https://example.supabase.co', 'service-role-key');
    const service = new RealtimeService();

    await service.notifyUser(userId, event, payload);

    expect(hoisted.mockClient.channel).toHaveBeenCalledWith(`user:${userId}`);
    expect(hoisted.mockChannel.httpSend).toHaveBeenCalledWith(event, payload);
  });
});
