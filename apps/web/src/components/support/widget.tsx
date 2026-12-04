'use client';

import { cx } from '@/components/ui/primitives';
import { Bot, Headset, Loader2, MessageCircle, Send, Star, X } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { usePathname } from 'next/navigation';
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';

type Message = { id: string; author: 'USER' | 'BOT' | 'AGENT' | 'SYSTEM'; body: string; createdAt: string; name: string | null };
type Chat = { id: string; status: 'BOT' | 'WAITING' | 'ACTIVE' | 'CLOSED'; rating: number | null; agent: string | null; typing: boolean; messages: Message[] };

const KEY = 'faith-support-secret';
const POLL_MS = 3000;
/** Full-screen calls and the staff console have no room for a floating chat. */
const HIDDEN = ['/meet/', '/studio/', '/space/', '/admin'];

/** A visitor's chat belongs to a secret only this browser keeps. */
function secret() {
  try {
    let s = localStorage.getItem(KEY);
    if (!s) {
      const b = new Uint8Array(24);
      crypto.getRandomValues(b);
      s = Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
      localStorage.setItem(KEY, s);
    }
    return s;
  } catch {
    return '';
  }
}

async function call<T>(path: string, body?: unknown): Promise<T> {
  const res = await fetch(`/api/v1/support/chats${path}`, {
    method: body === undefined ? 'GET' : 'POST',
    headers: { 'x-support-secret': secret(), ...(body === undefined ? {} : { 'content-type': 'application/json' }) },
    body: body === undefined ? undefined : JSON.stringify(body),
    credentials: 'same-origin',
  });
  if (!res.ok) throw new Error(String(res.status));
  return (await res.json()) as T;
}

/**
 * The help chat in the corner of every page. The FAITH assistant answers at once; asking for a
 * person puts the chat in the team's queue, and the assistant keeps answering until someone joins.
 */
export function SupportWidget() {
  const t = useTranslations();
  const locale = useLocale();
  const pathname = usePathname() ?? '';
  const [open, setOpen] = useState(false);
  const [chat, setChat] = useState<Chat | null>(null);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [calling, setCalling] = useState(false);
  const list = useRef<HTMLDivElement>(null);
  const lastAt = useRef<string | null>(null);

  const merge = useCallback((next: Chat, replace = false) => {
    setChat((cur) => {
      if (!cur || replace || cur.id !== next.id) return next;
      const seen = new Set(cur.messages.map((m) => m.id));
      return { ...next, messages: [...cur.messages, ...next.messages.filter((m) => !seen.has(m.id))] };
    });
    const last = next.messages[next.messages.length - 1];
    if (last) lastAt.current = last.createdAt;
  }, []);

  // Opening the panel picks up the chat this person already has.
  useEffect(() => {
    if (!open || chat) return;
    call<Chat | null>('/current').then((c) => c && merge(c, true)).catch(() => {});
  }, [open, chat, merge]);

  // While it is open, new messages arrive by themselves.
  useEffect(() => {
    if (!open || !chat || chat.status === 'CLOSED') return;
    const id = window.setInterval(() => {
      const after = lastAt.current ? `?after=${encodeURIComponent(lastAt.current)}` : '';
      call<Chat>(`/${chat.id}${after}`).then((c) => merge(c)).catch(() => {});
    }, POLL_MS);
    return () => window.clearInterval(id);
  }, [open, chat, merge]);

  useEffect(() => {
    list.current?.scrollTo({ top: list.current.scrollHeight, behavior: 'smooth' });
  }, [chat?.messages.length, chat?.typing]);

  if (HIDDEN.some((p) => pathname.includes(p))) return null;

  async function send(e?: FormEvent) {
    e?.preventDefault();
    const body = text.trim();
    if (!body || busy) return;
    setBusy(true);
    setFailed(false);
    try {
      if (!chat || chat.status === 'CLOSED') merge(await call<Chat>('', { message: body, locale }), true);
      else {
        await call(`/${chat.id}/messages`, { body });
        const after = lastAt.current ? `?after=${encodeURIComponent(lastAt.current)}` : '';
        merge(await call<Chat>(`/${chat.id}${after}`));
      }
      setText('');
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }

  async function act(path: 'handoff' | 'close') {
    if (!chat) return;
    try {
      merge(await call<Chat>(`/${chat.id}/${path}`, {}), true);
    } catch {
      setFailed(true);
    }
  }

  /** Asking for a person works before the first question too: the chat starts, then joins the queue. */
  async function handoff() {
    if (calling) return;
    setCalling(true);
    setFailed(false);
    try {
      const current = chat && chat.status !== 'CLOSED' ? chat : await call<Chat>('', { locale });
      merge(await call<Chat>(`/${current.id}/handoff`, {}), true);
    } catch {
      setFailed(true);
    } finally {
      setCalling(false);
    }
  }

  async function rate(n: number) {
    if (!chat) return;
    await call(`/${chat.id}/rating`, { rating: n }).catch(() => {});
    setChat({ ...chat, rating: n });
  }

  const status = chat?.status ?? 'BOT';
  return (
    <>
      {!open && (
        <button
          type="button" onClick={() => setOpen(true)} aria-label={t('support.open')} data-testid="support-open"
          className="fixed end-4 bottom-4 z-[95] grid size-13 place-items-center rounded-full bg-neon text-black shadow-[0_10px_40px_-8px_var(--neon)] transition-transform hover:scale-105 sm:end-6 sm:bottom-6"
        >
          <MessageCircle size={22} />
        </button>
      )}
      {open && (
        <section
          aria-label={t('support.title')} data-testid="support-panel"
          className="glass fixed inset-x-2 bottom-2 z-[95] flex h-[min(36rem,calc(100svh-1rem))] flex-col overflow-hidden rounded-[22px] border border-line-strong shadow-3 sm:inset-x-auto sm:end-6 sm:bottom-6 sm:w-[24rem]"
        >
          <header className="flex items-center gap-2.5 border-b border-line px-4 py-3">
            <span className="grid size-8 place-items-center rounded-full bg-accent-soft text-accent">{status === 'ACTIVE' ? <Headset size={16} /> : <Bot size={16} />}</span>
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-semibold">{t('support.title')}</span>
              <span className="block truncate text-xs text-muted">
                {status === 'ACTIVE' ? t('support.withAgent', { name: chat?.agent ?? 'FAITH' }) : status === 'WAITING' ? t('support.queued') : status === 'CLOSED' ? t('support.closed') : t('support.assistant')}
              </span>
            </span>
            <button type="button" onClick={() => setOpen(false)} aria-label={t('support.hide')} className="text-subtle hover:text-ink"><X size={18} /></button>
          </header>

          <div ref={list} className="flex-1 space-y-2.5 overflow-y-auto px-4 py-3" aria-live="polite">
            {!chat && <p className="rounded-2xl bg-surface-2 px-3 py-2 text-sm">{t('support.greeting')}</p>}
            {chat?.messages.map((m) => (
              m.author === 'SYSTEM'
                ? <p key={m.id} className="text-center text-xs text-subtle">{m.body}</p>
                : (
                  <div key={m.id} className={cx('flex', m.author === 'USER' ? 'justify-end' : 'justify-start')}>
                    <div className={cx('max-w-[85%] rounded-2xl px-3 py-2 text-sm whitespace-pre-wrap', m.author === 'USER' ? 'bg-neon text-black' : 'bg-surface-2')}>
                      {m.author === 'AGENT' && <span className="mb-0.5 block text-[0.7rem] font-medium text-accent">{m.name ?? t('support.agent')}</span>}
                      {m.body}
                    </div>
                  </div>
                )
            ))}
            {chat?.typing && <p className="flex items-center gap-1.5 text-xs text-subtle"><Loader2 size={12} className="animate-spin" />{t('support.typing')}</p>}
            {status === 'CLOSED' && chat && (
              <div className="rounded-2xl border border-line p-3 text-center">
                <p className="text-sm">{chat.rating ? t('support.thanks') : t('support.rate')}</p>
                {!chat.rating && (
                  <div className="mt-2 flex justify-center gap-1">
                    {[1, 2, 3, 4, 5].map((n) => (
                      <button key={n} type="button" onClick={() => rate(n)} aria-label={t('support.stars', { n })} className="text-warning hover:scale-110"><Star size={20} /></button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          {status === 'BOT' && (
            <div className="border-t border-line px-4 py-2">
              <button
                type="button" onClick={() => void handoff()} disabled={calling} aria-busy={calling} data-testid="support-handoff"
                className="flex w-full items-center justify-center gap-2 rounded-xl border border-accent/40 py-2 text-sm font-medium text-accent hover:border-accent hover:bg-accent-soft disabled:opacity-60"
              >
                {calling ? <Loader2 size={15} className="animate-spin" /> : <Headset size={15} />}{t('support.handoff')}
              </button>
            </div>
          )}
          {status === 'WAITING' && (
            <p className="flex items-center gap-2 border-t border-line px-4 py-2 text-xs text-muted" role="status" data-testid="support-waiting">
              <Loader2 size={13} className="shrink-0 animate-spin text-accent" />{t('support.waiting')}
            </p>
          )}
          <form onSubmit={send} className="flex items-end gap-2 border-t border-line p-3">
            <label htmlFor="support-input" className="sr-only">{t('support.placeholder')}</label>
            <textarea
              id="support-input" rows={1} value={text} maxLength={2000} placeholder={t('support.placeholder')} data-testid="support-input"
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); void send(); } }}
              className="fx-input max-h-28 min-h-10 flex-1 resize-none"
            />
            <button type="submit" disabled={busy || !text.trim()} aria-label={t('support.send')} className="grid size-10 place-items-center rounded-xl bg-neon text-black disabled:opacity-40">
              {busy ? <Loader2 size={16} className="animate-spin" /> : <Send size={16} />}
            </button>
          </form>
          {failed && <p className="px-4 pb-2 text-xs text-negative">{t('support.failed')}</p>}
          {chat && status !== 'CLOSED' && (
            <button type="button" onClick={() => act('close')} className="pb-2 text-xs text-subtle hover:text-ink">{t('support.end')}</button>
          )}
        </section>
      )}
    </>
  );
}
