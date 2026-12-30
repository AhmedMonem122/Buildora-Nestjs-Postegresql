import { Injectable } from '@nestjs/common';
import { createClient } from '@supabase/supabase-js';

type RealtimeChannel = {
  httpSend?: (event: string, payload: unknown) => Promise<unknown>;
  send?: (message: unknown) => Promise<unknown>;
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

  /**
   * Publishes a broadcast event on a Supabase Realtime channel. `httpSend`
   * posts over the REST broadcast endpoint, so no WebSocket subscription is
   * required in a short-lived serverless invocation. Delivery is best-effort
   * and never fails the primary operation.
   */
  async publish(channel: string, event: string, payload: unknown): Promise<void> {
    if (!this.client) {
      return;
    }

    let ch: RealtimeChannel | undefined;
    try {
      ch = this.client.channel(channel);
      if (typeof ch.httpSend === 'function') {
        await ch.httpSend(event, payload);
      } else if (typeof ch.send === 'function') {
        await ch.send({ type: 'broadcast', event, payload });
      }
    } catch {
      // Realtime delivery is best-effort; never fail the primary operation.
    } finally {
      if (ch) {
        this.client.removeChannel(ch);
      }
    }
  }

  async notifyUser(userId: string, event: string, payload: unknown): Promise<void> {
    await this.publish(`user:${userId}`, event, payload);
  }
}
