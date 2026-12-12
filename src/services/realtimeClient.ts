export type RealtimeEventHandler = (event: Record<string, unknown>) => void;

class PeerGroupRealtimeClient {
  private ws: WebSocket | null = null;
  private listeners = new Set<RealtimeEventHandler>();
  private identity: { userId: string; userName: string; userPhotoUrl: string } | null =
    null;
  private activeRoomJoin: Record<string, unknown> | null = null;
  private pendingMessages: Array<Record<string, unknown>> = [];
  private reconnectTimer: number | null = null;
  private intentionallyClosed = false;

  connect(identity: { userId: string; userName: string; userPhotoUrl: string }) {
    this.identity = identity;
    this.intentionallyClosed = false;

    if (
      this.ws &&
      (this.ws.readyState === WebSocket.OPEN ||
        this.ws.readyState === WebSocket.CONNECTING)
    ) {
      if (this.ws.readyState === WebSocket.OPEN) {
        this.send({ type: 'auth:identify', ...identity });
      }
      return;
    }

    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const url = `${protocol}//${window.location.host}/ws`;

    try {
      const socket = new WebSocket(url);
      this.ws = socket;

      socket.addEventListener('open', () => {
        if (this.identity) {
          socket.send(JSON.stringify({ type: 'auth:identify', ...this.identity }));
        }
        const queued = this.pendingMessages.splice(0, this.pendingMessages.length);
        for (const msg of queued) {
          socket.send(JSON.stringify(msg));
        }
        if (
          this.activeRoomJoin &&
          !queued.some((m) => m.type === 'room:join' && m.roomId === this.activeRoomJoin?.roomId)
        ) {
          socket.send(JSON.stringify(this.activeRoomJoin));
        }
      });

      socket.addEventListener('message', (msgEvent) => {
        try {
          const parsed = JSON.parse(String(msgEvent.data)) as Record<
            string,
            unknown
          >;
          for (const handler of this.listeners) {
            handler(parsed);
          }
        } catch {
          // Ignore malformed frame
        }
      });

      socket.addEventListener('close', () => {
        this.ws = null;
        if (!this.intentionallyClosed && this.identity) {
          if (this.reconnectTimer !== null) {
            window.clearTimeout(this.reconnectTimer);
          }
          this.reconnectTimer = window.setTimeout(() => {
            if (this.identity && !this.intentionallyClosed) {
              this.connect(this.identity);
            }
          }, 2500);
        }
      });
    } catch {
      // Ignore connection startup errors in offline mode
    }
  }

  disconnect() {
    this.intentionallyClosed = true;
    this.identity = null;
    this.activeRoomJoin = null;
    this.pendingMessages = [];
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.ws) {
      try {
        this.ws.close();
      } catch {
        // Ignore
      }
      this.ws = null;
    }
  }

  isConnected(): boolean {
    return Boolean(this.ws && this.ws.readyState === WebSocket.OPEN);
  }

  send(payload: Record<string, unknown>): boolean {
    if (payload.type === 'room:join') {
      this.activeRoomJoin = payload;
    } else if (payload.type === 'room:leave' && this.activeRoomJoin?.roomId === payload.roomId) {
      this.activeRoomJoin = null;
    }

    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(payload));
      return true;
    }
    if (this.ws && this.ws.readyState === WebSocket.CONNECTING) {
      this.pendingMessages.push(payload);
      return true;
    }
    return false;
  }

  subscribe(handler: RealtimeEventHandler): () => void {
    this.listeners.add(handler);
    return () => {
      this.listeners.delete(handler);
    };
  }
}

export const realtimeClient = new PeerGroupRealtimeClient();

export interface RoomReactionEvent {
  id: string;
  roomId: string;
  peerId: string;
  peerName: string;
  emoji: string;
}

/**
 * Modular reaction broadcast helper: dispatches over WebSocket signaling when
 * connected and gracefully no-ops when signaling is offline so local UI works independently.
 */
export function broadcastRoomReaction(reaction: RoomReactionEvent): boolean {
  if (!realtimeClient.isConnected()) {
    return false;
  }
  return realtimeClient.send({
    type: 'room:reaction',
    ...reaction,
  });
}
