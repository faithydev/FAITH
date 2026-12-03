import { Injectable, OnApplicationBootstrap, OnModuleDestroy } from '@nestjs/common';
import { HttpAdapterHost } from '@nestjs/core';
import { LIVE_REACTIONS } from '@faith/config';
import type { IncomingMessage, Server } from 'node:http';
import type { Duplex } from 'node:stream';
import { WebSocket, WebSocketServer } from 'ws';
import { randomToken } from '../core/crypto';
import { env } from '../core/env';
import { logger } from '../core/logger';
import { PrismaService } from '../core/prisma.service';
import { LiveAccess } from '../live/access';
import { Peer, RealtimeHub, TopicMeta } from './hub';
import { readTicket } from './ticket';

const PATH = '/v1/realtime';
/** Open sockets per address. Generous: mobile carriers put many people behind one address. */
const MAX_PER_IP = 40;
const MAX_TOPICS = 60;
/** Messages a socket may send per 10 seconds before it is closed. */
const BUDGET = 60;
const TOPIC_RE = /^(user|community|channel|conv|stream):[\w-]{1,64}$/;

type Conn = Peer & {
  ws: WebSocket;
  ip: string;
  authed: boolean;
  alive: boolean;
  budget: { n: number; reset: number };
  last: Map<string, number>;
};

/** The client address behind `TRUST_PROXY_HOPS` proxies, the way Express reads it. */
function clientIp(req: IncomingMessage) {
  const chain = String(req.headers['x-forwarded-for'] ?? '').split(',').map((s) => s.trim()).filter(Boolean);
  chain.push(req.socket.remoteAddress ?? '');
  return chain[Math.max(0, chain.length - 1 - env.TRUST_PROXY_HOPS)] ?? '';
}

const refuse = (socket: Duplex, status: string) => {
  socket.write(`HTTP/1.1 ${status}\r\nConnection: close\r\n\r\n`);
  socket.destroy();
};

/**
 * The live socket at /v1/realtime. A browser sends `{t:'auth', ticket}` first; after that it
 * subscribes to topics it may read and receives their events. Everything it says is checked:
 * topics against the database, typing and reactions against what it subscribed to, and the
 * volume of messages against a budget. Writes (messages, edits) go through the REST API.
 */
@Injectable()
export class RealtimeGateway implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly wss = new WebSocketServer({ noServer: true, maxPayload: 8 * 1024, perMessageDeflate: false });
  private readonly perIp = new Map<string, number>();
  private readonly viewerTimers = new Map<string, NodeJS.Timeout>();
  private timers: NodeJS.Timeout[] = [];

  constructor(
    private readonly hub: RealtimeHub,
    private readonly access: LiveAccess,
    private readonly prisma: PrismaService,
    private readonly adapter: HttpAdapterHost,
  ) {}

  onApplicationBootstrap() {
    const server = this.adapter.httpAdapter?.getHttpServer() as Server | undefined;
    if (!server) return;
    server.on('upgrade', (req: IncomingMessage, socket: Duplex, head: Buffer) => this.upgrade(req, socket, head));
    this.timers = [setInterval(() => this.heartbeat(), 25_000), setInterval(() => void this.revalidate(), 5 * 60_000)];
    for (const t of this.timers) t.unref();
  }

  onModuleDestroy() {
    this.timers.forEach(clearInterval);
    this.viewerTimers.forEach(clearTimeout);
    for (const ws of this.wss.clients) ws.terminate();
    this.wss.close();
  }

  private upgrade(req: IncomingMessage, socket: Duplex, head: Buffer) {
    socket.on('error', () => socket.destroy());
    if (new URL(req.url ?? '/', 'http://local').pathname !== PATH) return refuse(socket, '404 Not Found');
    const origin = req.headers.origin;
    // Cross-site pages may not open a socket on someone's behalf; tools without Origin need a ticket anyway.
    if (origin && origin !== env.WEB_ORIGIN && origin !== env.API_ORIGIN) return refuse(socket, '403 Forbidden');
    const ip = clientIp(req);
    if ((this.perIp.get(ip) ?? 0) >= MAX_PER_IP) return refuse(socket, '429 Too Many Requests');
    this.wss.handleUpgrade(req, socket, head, (ws) => this.connected(ws, ip));
  }

  private connected(ws: WebSocket, ip: string) {
    this.perIp.set(ip, (this.perIp.get(ip) ?? 0) + 1);
    const conn: Conn = {
      id: randomToken(9), userId: null, sessionId: null, name: '', topics: new Map<string, TopicMeta>(), voice: null,
      ws, ip, authed: false, alive: true, budget: { n: 0, reset: Date.now() + 10_000 }, last: new Map(),
      // A socket that cannot keep up (a stalled phone) is skipped rather than buffered without end.
      send: (raw: string) => { if (ws.readyState === WebSocket.OPEN && ws.bufferedAmount < 1_000_000) ws.send(raw); },
    };
    const authTimer = setTimeout(() => { if (!conn.authed) ws.close(4001, 'auth timeout'); }, 10_000);
    ws.on('pong', () => { conn.alive = true; });
    ws.on('error', () => {});
    ws.on('close', () => {
      clearTimeout(authTimer);
      const n = (this.perIp.get(ip) ?? 1) - 1;
      if (n > 0) this.perIp.set(ip, n);
      else this.perIp.delete(ip);
      if (!conn.authed) return;
      const streams = [...conn.topics.keys()].filter((t) => t.startsWith('stream:'));
      this.hub.drop(conn);
      streams.forEach((t) => this.viewersChanged(t));
    });
    ws.on('message', (data, binary) => {
      const now = Date.now();
      if (now > conn.budget.reset) conn.budget = { n: 0, reset: now + 10_000 };
      if (++conn.budget.n > BUDGET) return ws.close(4008, 'too many messages');
      if (binary) return;
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(data.toString()) as Record<string, unknown>;
      } catch {
        return;
      }
      if (!msg || typeof msg !== 'object') return;
      this.handle(conn, msg).catch((err: unknown) => logger.warn({ err: (err as Error).message }, 'realtime message failed'));
    });
  }

  private reply(conn: Conn, body: Record<string, unknown>) {
    conn.send(JSON.stringify(body));
  }

  private async handle(conn: Conn, msg: Record<string, unknown>) {
    if (!conn.authed) {
      if (msg.t === 'auth') await this.authenticate(conn, msg.ticket);
      return;
    }
    const topic = typeof msg.topic === 'string' ? msg.topic : '';
    switch (msg.t) {
      case 'ping':
        return this.reply(conn, { t: 'pong' });
      case 'sub':
        return this.subscribe(conn, topic);
      case 'unsub':
        if (!conn.topics.has(topic) || topic.startsWith('user:')) return;
        this.hub.leave(conn, topic);
        if (topic.startsWith('stream:')) this.viewersChanged(topic);
        return;
      case 'typing':
        if (!conn.userId || !conn.topics.has(topic) || !/^(channel|conv):/.test(topic) || this.throttled(conn, `typing:${topic}`, 2_000)) return;
        return this.hub.publish(topic, 'typing', { id: conn.userId, name: conn.name }, conn);
      case 'react':
        if (!conn.topics.has(topic) || !topic.startsWith('stream:') || !LIVE_REACTIONS.includes(msg.emoji as never)) return;
        if (this.throttled(conn, `react:${topic}`, 250)) return;
        return this.hub.publish(topic, 'reaction', { emoji: msg.emoji }, conn);
      case 'hand':
        if (!conn.userId || !conn.topics.has(topic) || !topic.startsWith('stream:') || this.throttled(conn, `hand:${topic}`, 1_000)) return;
        return this.hub.publish(topic, 'hand', { id: conn.userId, name: conn.name, up: msg.up === true });
      case 'voice':
        return this.voice(conn, msg.channelId);
      default:
        return;
    }
  }

  private throttled(conn: Conn, key: string, ms: number) {
    const now = Date.now();
    if (now - (conn.last.get(key) ?? 0) < ms) return true;
    conn.last.set(key, now);
    return false;
  }

  private async authenticate(conn: Conn, raw: unknown) {
    const ticket = readTicket(raw);
    if (!ticket) return conn.ws.close(4001, 'bad ticket');
    if (ticket.u) {
      const person = await this.person(ticket.u, ticket.s);
      if (!person) return conn.ws.close(4001, 'session ended');
      conn.userId = ticket.u;
      conn.sessionId = ticket.s;
      conn.name = person;
    }
    conn.authed = true;
    this.hub.add(conn);
    if (conn.userId) this.hub.join(conn, `user:${conn.userId}`, {});
    this.reply(conn, { t: 'ready', user: conn.userId ? { id: conn.userId, name: conn.name } : null });
  }

  /** The display name of a signed-in person whose session is still open, or null. */
  private async person(userId: string, sessionId: string | null) {
    if (!sessionId) return null;
    const s = await this.prisma.db.session.findUnique({
      where: { id: sessionId },
      select: { userId: true, revokedAt: true, expiresAt: true, user: { select: { status: true, profile: { select: { displayName: true } } } } },
    });
    if (!s || s.userId !== userId || s.revokedAt || s.expiresAt <= new Date() || s.user.status !== 'ACTIVE') return null;
    return s.user.profile?.displayName ?? 'FAITH';
  }

  private async subscribe(conn: Conn, topic: string) {
    if (conn.topics.has(topic)) return this.reply(conn, { t: 'subbed', topic });
    if (!TOPIC_RE.test(topic) || conn.topics.size >= MAX_TOPICS) return this.reply(conn, { t: 'denied', topic });
    const meta = await this.allowed(topic, conn.userId);
    if (!meta || conn.ws.readyState !== WebSocket.OPEN) return this.reply(conn, { t: 'denied', topic });
    this.hub.join(conn, topic, meta);
    this.reply(conn, { t: 'subbed', topic });
    if (topic.startsWith('stream:')) this.viewersChanged(topic);
  }

  /** May this person listen to this topic? The answer carries what to watch for revocation. */
  async allowed(topic: string, userId: string | null): Promise<TopicMeta | null> {
    const [kind, id] = [topic.slice(0, topic.indexOf(':')), topic.slice(topic.indexOf(':') + 1)];
    // A person who is not signed in may only watch an open broadcast.
    if (!userId && kind !== 'stream') return null;
    switch (kind) {
      case 'user':
        return id === userId ? {} : null;
      case 'community': {
        const a = await this.access.community(id, userId);
        return a?.canRead ? { communityId: id } : null;
      }
      case 'channel': {
        const ch = await this.prisma.db.communityChannel.findUnique({ where: { id }, select: { communityId: true, kind: true } });
        if (!ch || ch.kind !== 'CHAT') return null;
        const a = await this.access.community(ch.communityId, userId);
        return a?.canRead ? { communityId: ch.communityId } : null;
      }
      case 'conv': {
        const p = await this.prisma.db.conversationParticipant.findUnique({ where: { conversationId_userId: { conversationId: id, userId: userId! } } });
        return p ? {} : null;
      }
      case 'stream': {
        const w = await this.access.watch(id, userId).catch(() => null);
        return w?.allowed ? { communityId: w.stream.communityId ?? undefined, host: w.host } : null;
      }
      default:
        return null;
    }
  }

  /** Sitting in a voice room is shown to the community; only its members may. */
  private async voice(conn: Conn, channelId: unknown) {
    if (!conn.userId) return;
    if (channelId === null) return this.hub.setVoice(conn, null);
    if (typeof channelId !== 'string' || !/^[\w-]{1,64}$/.test(channelId)) return;
    const ch = await this.prisma.db.communityChannel.findUnique({ where: { id: channelId }, select: { communityId: true, kind: true } });
    if (!ch || ch.kind !== 'VOICE' || !conn.topics.has(`community:${ch.communityId}`)) return;
    const a = await this.access.community(ch.communityId, conn.userId);
    if (!a?.member) return;
    this.hub.setVoice(conn, { communityId: ch.communityId, channelId });
  }

  /** Viewer counts go out at most once a second per broadcast, however busy the door is. */
  private viewersChanged(topic: string) {
    if (this.viewerTimers.has(topic)) return;
    const timer = setTimeout(() => {
      this.viewerTimers.delete(topic);
      this.hub.publish(topic, 'viewers', { count: this.hub.count(topic) });
    }, 1_000);
    timer.unref();
    this.viewerTimers.set(topic, timer);
  }

  private heartbeat() {
    for (const peer of this.hub.peers) {
      const conn = peer as Conn;
      if (!conn.alive) {
        conn.ws.terminate();
        continue;
      }
      conn.alive = false;
      conn.ws.ping();
    }
  }

  /**
   * Every few minutes: sessions that ended (sign-out, another device, a block) lose their
   * sockets, and topics whose access ended (a ban, an expired VIP membership) are closed.
   */
  async revalidate() {
    for (const peer of [...this.hub.peers]) {
      const conn = peer as Conn;
      if (!conn.userId) continue;
      try {
        if (!(await this.person(conn.userId, conn.sessionId))) {
          conn.ws.close(4001, 'session ended');
          continue;
        }
        for (const topic of [...conn.topics.keys()]) {
          if (topic.startsWith('user:')) continue;
          if (await this.allowed(topic, conn.userId)) continue;
          this.hub.leave(conn, topic);
          this.reply(conn, { t: 'revoked', topic });
        }
      } catch (err) {
        logger.warn({ err: (err as Error).message }, 'realtime revalidation failed');
      }
    }
  }
}
