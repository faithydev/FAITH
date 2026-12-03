'use client';

import { useEffect, useRef, useSyncExternalStore } from 'react';
import { clientApi } from './client';

export type RealtimeStatus = 'idle' | 'connecting' | 'open' | 'offline';
/** `$denied` and `$revoked` say the server refused or took back a topic. */
export type Handler = (type: string, data: any) => void;
type Frame = { t: string; topic?: string; type?: string; data?: unknown; user?: { id: string; name: string } | null };

/**
 * One live socket per tab, shared by every component that listens. It opens when the first
 * component subscribes, closes a little after the last one leaves, reconnects with backoff when
 * the network drops, and then subscribes again and tells listeners to fetch what they missed.
 */
class RealtimeClient {
  status: RealtimeStatus = 'idle';
  me: { id: string; name: string } | null = null;
  private ws: WebSocket | null = null;
  private ready = false;
  private opening = false;
  private attempts = 0;
  private everReady = false;
  private retryTimer: ReturnType<typeof setTimeout> | undefined;
  private idleTimer: ReturnType<typeof setTimeout> | undefined;
  private readonly handlers = new Map<string, Set<Handler>>();
  private readonly statusListeners = new Set<() => void>();
  private readonly reconnectListeners = new Set<() => void>();

  constructor() {
    window.addEventListener('online', () => this.wake());
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') this.wake(); });
  }

  subscribe(topic: string, handler: Handler) {
    let set = this.handlers.get(topic);
    if (!set) {
      this.handlers.set(topic, (set = new Set()));
      if (this.ready) this.raw({ t: 'sub', topic });
    }
    set.add(handler);
    clearTimeout(this.idleTimer);
    void this.open();
    return () => {
      set.delete(handler);
      if (set.size > 0) return;
      this.handlers.delete(topic);
      if (this.ready) this.raw({ t: 'unsub', topic });
      if (this.handlers.size === 0) this.idleTimer = setTimeout(() => this.close(), 20_000);
    };
  }

  send(msg: Record<string, unknown>) {
    if (this.ready) this.raw(msg);
  }

  onStatus(cb: () => void) {
    this.statusListeners.add(cb);
    return () => { this.statusListeners.delete(cb); };
  }

  onReconnect(cb: () => void) {
    this.reconnectListeners.add(cb);
    return () => { this.reconnectListeners.delete(cb); };
  }

  /** The signed-in person changed (sign-in or sign-out without a full reload): start over. */
  expect(userId: string | null) {
    if (this.ready && (this.me?.id ?? null) !== userId) {
      this.ws?.close();
    }
  }

  private raw(msg: Record<string, unknown>) {
    if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(msg));
  }

  private setStatus(s: RealtimeStatus) {
    if (this.status === s) return;
    this.status = s;
    this.statusListeners.forEach((cb) => cb());
  }

  private wake() {
    if (this.handlers.size === 0 || this.ws || this.opening) return;
    clearTimeout(this.retryTimer);
    this.attempts = 0;
    void this.open();
  }

  private close() {
    if (this.handlers.size > 0) return;
    clearTimeout(this.retryTimer);
    this.ws?.close();
    this.ws = null;
    this.ready = false;
    this.setStatus('idle');
  }

  private async open() {
    if (this.ws || this.opening || this.handlers.size === 0) return;
    this.opening = true;
    this.setStatus(this.everReady ? 'offline' : 'connecting');
    let ticket: { ticket: string; url: string };
    try {
      ticket = await clientApi<{ ticket: string; url: string }>('/realtime/ticket', { body: {} });
    } catch {
      this.opening = false;
      return this.retry();
    }
    this.opening = false;
    if (this.handlers.size === 0) return this.setStatus('idle');
    const ws = new WebSocket(ticket.url);
    this.ws = ws;
    ws.onopen = () => ws.send(JSON.stringify({ t: 'auth', ticket: ticket.ticket }));
    ws.onmessage = (e: MessageEvent<string>) => {
      let m: Frame;
      try {
        m = JSON.parse(e.data) as Frame;
      } catch {
        return;
      }
      if (m.t === 'ready') {
        this.ready = true;
        this.me = m.user ?? null;
        this.attempts = 0;
        this.setStatus('open');
        for (const topic of this.handlers.keys()) this.raw({ t: 'sub', topic });
        if (this.everReady) this.reconnectListeners.forEach((cb) => cb());
        this.everReady = true;
      } else if (m.t === 'event' && m.topic) {
        this.handlers.get(m.topic)?.forEach((h) => h(m.type!, m.data));
      } else if ((m.t === 'denied' || m.t === 'revoked') && m.topic) {
        this.handlers.get(m.topic)?.forEach((h) => h(`$${m.t}`, null));
      }
    };
    ws.onclose = () => {
      if (this.ws !== ws) return;
      this.ws = null;
      this.ready = false;
      if (this.handlers.size === 0) return this.setStatus('idle');
      this.retry();
    };
    ws.onerror = () => {};
  }

  private retry() {
    this.setStatus('offline');
    clearTimeout(this.retryTimer);
    const delay = Math.min(15_000, 800 * 2 ** this.attempts) * (0.7 + Math.random() * 0.6);
    this.attempts += 1;
    this.retryTimer = setTimeout(() => void this.open(), delay);
  }
}

let client: RealtimeClient | null = null;
export function realtime(): RealtimeClient | null {
  if (typeof window === 'undefined') return null;
  return (client ??= new RealtimeClient());
}

/** Listens to one topic while the component is mounted. The handler may change between renders. */
export function useTopic(topic: string | null | undefined, handler: Handler) {
  const ref = useRef(handler);
  useEffect(() => {
    ref.current = handler;
  });
  useEffect(() => {
    const rt = realtime();
    if (!topic || !rt) return;
    return rt.subscribe(topic, (type, data) => ref.current(type, data));
  }, [topic]);
}

export function useRealtimeStatus(): RealtimeStatus {
  return useSyncExternalStore(
    (cb) => realtime()?.onStatus(cb) ?? (() => {}),
    () => realtime()?.status ?? 'idle',
    () => 'idle',
  );
}

/** Runs after the socket comes back from a drop, so a view can fetch what it missed. */
export function useReconnect(cb: () => void) {
  const ref = useRef(cb);
  useEffect(() => {
    ref.current = cb;
  });
  useEffect(() => realtime()?.onReconnect(() => ref.current()), []);
}

export function sendRealtime(msg: Record<string, unknown>) {
  realtime()?.send(msg);
}
