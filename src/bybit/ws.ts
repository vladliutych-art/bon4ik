// Публичные WebSocket-потоки Bybit v5: одно соединение на категорию,
// подписки по темам, пинг каждые 20 с и переподключение с паузой.

import type { Category } from './rest';

export type WsMessage = { topic: string; type?: 'snapshot' | 'delta'; ts: number; data: any };
type Handler = (msg: WsMessage) => void;

const URLS: Record<Category, string> = {
  spot: 'wss://stream.bybit.com/v5/public/spot',
  linear: 'wss://stream.bybit.com/v5/public/linear',
};

class BybitSocket {
  private ws: WebSocket | null = null;
  private handlers = new Map<string, Set<Handler>>();
  private pingTimer: number | undefined;
  private retry = 0;

  constructor(private url: string) {}

  subscribe(topic: string, handler: Handler): () => void {
    let set = this.handlers.get(topic);
    if (!set) {
      set = new Set();
      this.handlers.set(topic, set);
      this.send({ op: 'subscribe', args: [topic] });
    }
    set.add(handler);
    this.ensureOpen();
    return () => {
      set!.delete(handler);
      if (set!.size === 0 && this.handlers.get(topic) === set) {
        this.handlers.delete(topic);
        this.send({ op: 'unsubscribe', args: [topic] });
      }
    };
  }

  private send(payload: object) {
    // Пока сокет подключается, ничего не шлём: при открытии подпишемся на все темы сразу.
    if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(payload));
  }

  private ensureOpen() {
    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) return;
    this.connect();
  }

  private connect() {
    const ws = new WebSocket(this.url);
    this.ws = ws;
    ws.onopen = () => {
      this.retry = 0;
      const topics = [...this.handlers.keys()];
      // Спот принимает не больше 10 тем в одном запросе.
      for (let i = 0; i < topics.length; i += 10) this.send({ op: 'subscribe', args: topics.slice(i, i + 10) });
      this.pingTimer = window.setInterval(() => this.send({ op: 'ping' }), 20000);
    };
    ws.onmessage = (e) => {
      const msg = JSON.parse(e.data);
      if (msg.topic) this.handlers.get(msg.topic)?.forEach((h) => h(msg));
    };
    ws.onclose = () => {
      window.clearInterval(this.pingTimer);
      if (this.ws !== ws) return;
      this.ws = null;
      if (this.handlers.size === 0) return;
      const delay = Math.min(1000 * 2 ** this.retry++, 15000);
      window.setTimeout(() => this.ensureOpen(), delay);
    };
    ws.onerror = () => ws.close();
  }
}

export const sockets: Record<Category, BybitSocket> = {
  spot: new BybitSocket(URLS.spot),
  linear: new BybitSocket(URLS.linear),
};
