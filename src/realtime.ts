import type { ClientRealtimeEvent, ServerRealtimeEvent } from './types';

export type RealtimeMessageHandler = (event: ServerRealtimeEvent) => void;
export type RealtimeConnectionHandler = (connected: boolean) => void;

export class LoftRealtimeClient {
  private ws: WebSocket | null = null;
  private reconnectTimer: number | null = null;
  private reconnectDelayMs = 1000;
  private disposed = false;
  private shouldReconnect = true;
  private pendingQueue: ClientRealtimeEvent[] = [];
  private joinStateProvider: (() => ClientRealtimeEvent) | null = null;
  private onMessage: RealtimeMessageHandler;
  private onConnectionChange?: RealtimeConnectionHandler;
  public roomId: string;

  constructor(
    onMessage: RealtimeMessageHandler,
    onConnectionChange?: RealtimeConnectionHandler
  ) {
    this.onMessage = onMessage;
    this.onConnectionChange = onConnectionChange;
    const params = new URLSearchParams(window.location.search);
    const rawRoom = params.get('room') ?? 'loft-main';
    this.roomId = rawRoom.trim().replace(/[^A-Za-z0-9_-]/g, '').slice(0, 48) || 'loft-main';
  }

  public setRoomId(nextRoomId: string): void {
    const clean = nextRoomId.trim().replace(/[^A-Za-z0-9_-]/g, '').slice(0, 48);
    if (clean) {
      this.roomId = clean;
    }
  }

  public sendJoinNow(): void {
    if (this.joinStateProvider) {
      this.send(this.joinStateProvider());
    }
  }

  public setJoinProvider(provider: () => ClientRealtimeEvent): void {
    this.joinStateProvider = provider;
  }

  public connect(): void {
    if (this.disposed) return;
    this.shouldReconnect = true;
    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) {
      return;
    }

    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const url = `${protocol}//${window.location.host}/ws`;

    try {
      const ws = new WebSocket(url);
      this.ws = ws;

      ws.addEventListener('open', () => {
        this.reconnectDelayMs = 1000;
        this.onConnectionChange?.(true);
        if (this.joinStateProvider) {
          this.sendImmediate(this.joinStateProvider());
        }
        while (this.pendingQueue.length > 0 && ws.readyState === WebSocket.OPEN) {
          const next = this.pendingQueue.shift();
          if (next) this.sendImmediate(next);
        }
      });

      ws.addEventListener('message', (ev) => {
        try {
          const parsed = JSON.parse(String(ev.data)) as ServerRealtimeEvent;
          this.onMessage(parsed);
        } catch {
          // Ignore malformed frame
        }
      });

      ws.addEventListener('close', () => {
        this.ws = null;
        this.onConnectionChange?.(false);
        this.scheduleReconnect();
      });

      ws.addEventListener('error', () => {
        ws.close();
      });
    } catch {
      this.scheduleReconnect();
    }
  }

  private scheduleReconnect(): void {
    if (this.disposed || !this.shouldReconnect || this.reconnectTimer !== null) return;
    const delay = this.reconnectDelayMs;
    this.reconnectDelayMs = Math.min(5000, Math.round(this.reconnectDelayMs * 1.6));
    this.reconnectTimer = window.setTimeout(() => {
      this.reconnectTimer = null;
      this.connect();
    }, delay);
  }

  private sendImmediate(event: ClientRealtimeEvent): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(event));
    }
  }

  public send(event: ClientRealtimeEvent): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(event));
    } else if (event.type !== 'typing') {
      if (this.pendingQueue.length < 32) {
        this.pendingQueue.push(event);
      }
    }
  }

  public disconnect(): void {
    this.shouldReconnect = false;
    if (this.reconnectTimer !== null) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    this.pendingQueue = [];
    this.ws?.close();
    this.ws = null;
    this.onConnectionChange?.(false);
  }

  public dispose(): void {
    this.disposed = true;
    this.shouldReconnect = false;
    if (this.reconnectTimer !== null) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    this.ws?.close();
    this.ws = null;
  }
}
