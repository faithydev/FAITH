import { createHash, createHmac } from 'node:crypto';
import { randomToken, safeEqual } from '../core/crypto';
import { env } from '../core/env';

/**
 * The web app and the API live on different domains, so the browser's session cookie never
 * reaches a WebSocket opened straight to the API. The page asks the API (through the web app,
 * with its cookie) for a ticket instead: a one-minute signed note naming the session, sent as the
 * first message on the socket rather than in the address, where proxies would log it.
 */
export type Ticket = { u: string | null; s: string | null; e: number; r: string };

const TTL_MS = 60_000;
const key = () => createHash('sha256').update(`faith-realtime-ticket:${env.APP_ENCRYPTION_KEY}`).digest();
const sign = (body: string) => createHmac('sha256', key()).update(body).digest('base64url');

export function issueTicket(userId: string | null, sessionId: string | null): string {
  const t: Ticket = { u: userId, s: sessionId, e: Date.now() + TTL_MS, r: randomToken(9) };
  const body = Buffer.from(JSON.stringify(t)).toString('base64url');
  return `${body}.${sign(body)}`;
}

/** Tickets already used, kept until they would have expired anyway: each one opens one socket. */
const spent = new Map<string, number>();
let swept = 0;

function spend(t: Ticket) {
  const now = Date.now();
  if (now - swept > 10_000) {
    swept = now;
    for (const [r, e] of spent) if (e < now) spent.delete(r);
  }
  if (spent.has(t.r)) return false;
  spent.set(t.r, t.e);
  return true;
}

/** The ticket's contents if it is genuine, unexpired and not used before; null otherwise. */
export function readTicket(raw: unknown): Ticket | null {
  if (typeof raw !== 'string' || raw.length > 600) return null;
  const [body, mac] = raw.split('.');
  if (!body || !mac || !safeEqual(sign(body), mac)) return null;
  try {
    const t = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as Ticket;
    if (typeof t.e !== 'number' || t.e < Date.now() || typeof t.r !== 'string') return null;
    if (t.u !== null && typeof t.u !== 'string') return null;
    return spend(t) ? t : null;
  } catch {
    return null;
  }
}

/** Where browsers open the socket: the API's own public address. */
export const realtimeUrl = () => `${env.API_ORIGIN.replace(/^http/, 'ws')}/v1/realtime`;
