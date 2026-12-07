import { Injectable } from '@nestjs/common';
import { createClient } from '@supabase/supabase-js';

type RealtimeChannel = {
  send: (message: unknown) => Promise<unknown>;
};

type RealtimeClient = {
  channel: (name: string) => RealtimeChannel;
  removeChannel: (channel: RealtimeChannel) => void;
};

@Injectable()
export class RealtimeService {
  private readonly client: RealtimeClient | null;

  constructor() {
    const url = process.env.SUPABASE_URL;
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
    this.client = url && key ? (createClient(url, key) as unknown as RealtimeClient) : null;
  }

  async publish(channel: string, event: string, payload: unknown): Promise<void> {
    if (!this.client) {
      return;
    }

    try {
      const ch = this.client.channel(channel);
      await ch.send({ type: 'broadcast', event, payload });
      this.client.removeChannel(ch);
    } catch {
      // Realtime delivery is best-effort; never fail the primary operation.
    }
  }

  async notifyUser(userId: string, event: string, payload: unknown): Promise<void> {
    await this.publish(`user:${userId}`, event, payload);
  }
}
