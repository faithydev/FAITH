'use client';

import { ConfirmDialog, toast, useErrorMessage } from '@/components/ui/client';
import { buttonClass, cx } from '@/components/ui/primitives';
import { clientApi } from '@/lib/client';
import { ApiError } from '@/lib/errors';
import { sendRealtime, useReconnect, useTopic } from '@/lib/realtime';
import { LIVE_REACTIONS } from '@faith/config';
import { ArrowDown, CornerUpLeft, Hash, Loader2, Pencil, SendHorizontal, SmilePlus, Trash2, X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Popover } from 'radix-ui';
import { Fragment, useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { Avatar } from '../call';

export type Reaction = { emoji: string; count: number; users: string[] };
export type ChatMessage = {
  id: string; channelId: string; body: string; createdAt: string; editedAt: string | null;
  author: { id: string; name: string; username: string | null };
  replyTo: { id: string; body: string; deleted: boolean; author: { name: string } } | null;
  reactions: Reaction[];
};

const URL_RE = /(https?:\/\/[^\s<>"']+)/g;

/** Plain text with links made clickable. Nothing else is interpreted, so nothing can be injected. */
export function RichText({ text }: { text: string }) {
  const parts = text.split(URL_RE);
  return (
    <>
      {parts.map((p, i) => (i % 2 === 1
        ? <a key={i} href={p} target="_blank" rel="noopener noreferrer nofollow ugc" className="text-neon underline-offset-2 hover:underline break-all">{p}</a>
        : <Fragment key={i}>{p}</Fragment>))}
    </>
  );
}

function dayLabel(d: Date, locale: string, t: (k: string) => string) {
  const today = new Date();
  const y = new Date(today);
  y.setDate(today.getDate() - 1);
  if (d.toDateString() === today.toDateString()) return t('live.chat.today');
  if (d.toDateString() === y.toDateString()) return t('live.chat.yesterday');
  return d.toLocaleDateString(locale, { dateStyle: 'long' });
}

function Typing({ names }: { names: string[] }) {
  const t = useTranslations();
  if (names.length === 0) return <div className="h-5" />;
  return (
    <div className="flex h-5 items-center gap-1.5 px-4 text-xs text-muted" aria-live="polite">
      <span className="flex gap-0.5" aria-hidden>{[0, 1, 2].map((i) => <span key={i} className="size-1 animate-bounce rounded-full bg-muted" style={{ animationDelay: `${i * 120}ms` }} />)}</span>
      {names.length === 1 ? t('live.chat.typingOne', { name: names[0]! }) : t('live.chat.typingMany')}
    </div>
  );
}

/**
 * One chat channel: history with older pages on demand, messages arriving live, replies,
 * reactions, edits and removals, typing indicators and unread marks.
 */
export function ChatView({ channel, me, canWrite, moderator, locale, joinAction, onRead }: {
  channel: { id: string; name: string; topic: string | null };
  me: { id: string; name: string };
  canWrite: boolean;
  moderator: boolean;
  locale: string;
  joinAction?: ReactNode;
  onRead: () => void;
}) {
  const t = useTranslations();
  const errorMessage = useErrorMessage();
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [more, setMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [older, setOlder] = useState(false);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [replyTo, setReplyTo] = useState<ChatMessage | null>(null);
  const [editing, setEditing] = useState<{ id: string; body: string } | null>(null);
  const [removing, setRemoving] = useState<string | null>(null);
  const [typing, setTyping] = useState<Record<string, { name: string; until: number }>>({});
  const [pill, setPill] = useState(false);
  const scroller = useRef<HTMLDivElement>(null);
  const atBottom = useRef(true);
  const keepOffset = useRef<number | null>(null);
  const lastTyping = useRef(0);
  const lastRead = useRef(0);
  const input = useRef<HTMLTextAreaElement>(null);
  const onReadRef = useRef(onRead);
  useEffect(() => {
    onReadRef.current = onRead;
  });

  const markRead = useCallback(() => {
    const now = Date.now();
    if (now - lastRead.current < 3000) return;
    lastRead.current = now;
    void clientApi(`/channels/${channel.id}/read`, { body: {} }).catch(() => {});
    onReadRef.current();
  }, [channel.id]);

  const errorRef = useRef(errorMessage);
  useEffect(() => {
    errorRef.current = errorMessage;
  });
  const load = useCallback(async () => {
    try {
      const page = await clientApi<{ messages: ChatMessage[]; more: boolean }>(`/channels/${channel.id}/messages`);
      setMessages(page.messages);
      setMore(page.more);
      atBottom.current = true;
    } catch (e) {
      toast.error(errorRef.current(e));
    } finally {
      setLoading(false);
    }
  }, [channel.id]);

  useEffect(() => {
    setLoading(true);
    setMessages([]);
    setReplyTo(null);
    setEditing(null);
    setTyping({});
    void load();
    markRead();
  }, [load, markRead]);

  // After a dropped connection, fetch what arrived meanwhile.
  useReconnect(() => void load());

  const loadOlder = async () => {
    if (!messages[0]) return;
    setOlder(true);
    try {
      const page = await clientApi<{ messages: ChatMessage[]; more: boolean }>(`/channels/${channel.id}/messages?before=${messages[0].id}`);
      keepOffset.current = (scroller.current?.scrollHeight ?? 0) - (scroller.current?.scrollTop ?? 0);
      setMessages((m) => [...page.messages, ...m]);
      setMore(page.more);
    } finally {
      setOlder(false);
    }
  };

  useLayoutEffect(() => {
    const el = scroller.current;
    if (!el) return;
    if (keepOffset.current !== null) {
      el.scrollTop = el.scrollHeight - keepOffset.current;
      keepOffset.current = null;
    } else if (atBottom.current) {
      el.scrollTop = el.scrollHeight;
    }
  }, [messages]);

  const onScroll = () => {
    const el = scroller.current;
    if (!el) return;
    atBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
    if (atBottom.current) setPill(false);
  };

  useTopic(`channel:${channel.id}`, (type, data) => {
    if (type === 'message.new') {
      const m = data as ChatMessage;
      setMessages((list) => (list.some((x) => x.id === m.id) ? list : [...list, m]));
      setTyping((ty) => { const n = { ...ty }; delete n[m.author.id]; return n; });
      if (!atBottom.current && m.author.id !== me.id) setPill(true);
      if (document.visibilityState === 'visible') markRead();
    } else if (type === 'message.edit') {
      const m = data as ChatMessage;
      setMessages((list) => list.map((x) => (x.id === m.id ? m : x)));
    } else if (type === 'message.delete') {
      const { id } = data as { id: string };
      setMessages((list) => list.filter((x) => x.id !== id).map((x) => (x.replyTo?.id === id ? { ...x, replyTo: { ...x.replyTo, body: '', deleted: true } } : x)));
    } else if (type === 'message.reactions') {
      const { id, reactions } = data as { id: string; reactions: Reaction[] };
      setMessages((list) => list.map((x) => (x.id === id ? { ...x, reactions } : x)));
    } else if (type === 'typing') {
      const { id, name } = data as { id: string; name: string };
      if (id !== me.id) setTyping((ty) => ({ ...ty, [id]: { name, until: Date.now() + 4000 } }));
    }
  });

  useEffect(() => {
    const timer = setInterval(() => {
      setTyping((ty) => {
        const now = Date.now();
        const live = Object.entries(ty).filter(([, v]) => v.until > now);
        return live.length === Object.keys(ty).length ? ty : Object.fromEntries(live);
      });
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  const send = async () => {
    const body = text.trim();
    if (!body || sending) return;
    setSending(true);
    try {
      const m = await clientApi<ChatMessage>(`/channels/${channel.id}/messages`, { body: { body, replyToId: replyTo?.id } });
      atBottom.current = true;
      setMessages((list) => (list.some((x) => x.id === m.id) ? list : [...list, m]));
      setText('');
      setReplyTo(null);
    } catch (e) {
      toast.error(e instanceof ApiError && e.code === 'SLOW_DOWN' ? t('live.chat.slowDown') : errorMessage(e));
    } finally {
      setSending(false);
      input.current?.focus();
    }
  };

  const saveEdit = async () => {
    if (!editing) return;
    try {
      const m = await clientApi<ChatMessage>(`/channel-messages/${editing.id}`, { method: 'PATCH', body: { body: editing.body } });
      setMessages((list) => list.map((x) => (x.id === m.id ? m : x)));
      setEditing(null);
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };

  const react = async (m: ChatMessage, emoji: string) => {
    if (!canWrite) return;
    try {
      const r = await clientApi<{ id: string; reactions: Reaction[] }>(`/channel-messages/${m.id}/reactions`, { method: 'PUT', body: { emoji } });
      setMessages((list) => list.map((x) => (x.id === r.id ? { ...x, reactions: r.reactions } : x)));
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };

  const remove = async () => {
    if (!removing) return;
    try {
      await clientApi(`/channel-messages/${removing}`, { method: 'DELETE' });
      setMessages((list) => list.filter((x) => x.id !== removing));
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setRemoving(null);
    }
  };

  const onType = (v: string) => {
    setText(v);
    const now = Date.now();
    if (v && now - lastTyping.current > 2500) {
      lastTyping.current = now;
      sendRealtime({ t: 'typing', topic: `channel:${channel.id}` });
    }
  };

  const names = Object.values(typing).map((v) => v.name);

  return (
    <div className="flex h-full min-h-0 flex-col">
      <header className="flex h-12 shrink-0 items-center gap-2 border-b border-line px-4">
        <Hash size={18} className="text-subtle" />
        <h1 className="truncate font-semibold">{channel.name}</h1>
        {channel.topic && <p className="hidden truncate border-s border-line ps-3 text-sm text-muted md:block">{channel.topic}</p>}
      </header>

      <div ref={scroller} onScroll={onScroll} className="relative min-h-0 flex-1 overflow-y-auto py-3">
        {loading ? (
          <div className="grid h-full place-items-center"><Loader2 className="animate-spin text-subtle" /></div>
        ) : (
          <>
            {more ? (
              <div className="flex justify-center pb-3">
                <button onClick={() => void loadOlder()} disabled={older} className={buttonClass('ghost', 'sm')}>{older && <Loader2 size={14} className="animate-spin" />}{t('live.chat.loadOlder')}</button>
              </div>
            ) : (
              <div className="px-4 pt-6 pb-4">
                <span className="grid size-14 place-items-center rounded-full bg-surface-2"><Hash size={26} /></span>
                <p className="mt-3 font-display text-2xl font-semibold">{t('live.chat.empty', { channel: channel.name })}</p>
              </div>
            )}
            {messages.map((m, i) => {
              const prev = messages[i - 1];
              const at = new Date(m.createdAt);
              const newDay = !prev || new Date(prev.createdAt).toDateString() !== at.toDateString();
              const grouped = !!prev && !newDay && !m.replyTo && prev.author.id === m.author.id && at.getTime() - new Date(prev.createdAt).getTime() < 5 * 60_000;
              const mine = m.author.id === me.id;
              return (
                <Fragment key={m.id}>
                  {newDay && (
                    <div className="my-3 flex items-center gap-3 px-4 text-xs text-subtle">
                      <span className="h-px flex-1 bg-line" />{dayLabel(at, locale, t)}<span className="h-px flex-1 bg-line" />
                    </div>
                  )}
                  <div className={cx('group relative flex gap-3 px-4 hover:bg-white/[0.025]', grouped ? 'py-0.5' : 'mt-2 pt-1 pb-0.5')}>
                    <div className="w-10 shrink-0">
                      {grouped
                        ? <span className="invisible block pt-1 text-[0.65rem] text-subtle group-hover:visible">{at.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' })}</span>
                        : <Avatar name={m.author.name} size="md" />}
                    </div>
                    <div className="min-w-0 flex-1">
                      {m.replyTo && (
                        <p className="mb-0.5 flex items-center gap-1.5 truncate text-xs text-subtle">
                          <CornerUpLeft size={12} />
                          {m.replyTo.deleted ? <em>{t('live.chat.deleted')}</em> : <><span className="font-medium text-muted">{m.replyTo.author.name}</span><span className="truncate">{m.replyTo.body}</span></>}
                        </p>
                      )}
                      {!grouped && (
                        <p className="text-sm">
                          <span className={cx('font-semibold', mine ? 'text-neon' : 'text-ink')}>{m.author.name}</span>
                          <span className="ms-2 text-xs text-subtle">{at.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' })}</span>
                        </p>
                      )}
                      {editing?.id === m.id ? (
                        <form onSubmit={(e) => { e.preventDefault(); void saveEdit(); }} className="mt-1 space-y-2">
                          <textarea
                            value={editing.body} autoFocus maxLength={4000} rows={2}
                            onChange={(e) => setEditing({ ...editing, body: e.target.value })}
                            onKeyDown={(e) => { if (e.key === 'Escape') setEditing(null); if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); void saveEdit(); } }}
                            className="fx-input min-h-0 resize-none py-2"
                          />
                          <div className="flex gap-2 text-xs">
                            <button type="submit" className="text-neon">{t('live.chat.save')}</button>
                            <button type="button" onClick={() => setEditing(null)} className="text-muted">{t('live.chat.cancel')}</button>
                          </div>
                        </form>
                      ) : (
                        <p className="text-[0.9375rem] leading-relaxed break-words whitespace-pre-wrap text-ink/90">
                          <RichText text={m.body} />
                          {m.editedAt && <span className="ms-1 text-[0.65rem] text-subtle">({t('live.chat.edited')})</span>}
                        </p>
                      )}
                      {m.reactions.length > 0 && (
                        <div className="mt-1 flex flex-wrap gap-1">
                          {m.reactions.map((r) => (
                            <button
                              key={r.emoji} onClick={() => void react(m, r.emoji)} disabled={!canWrite}
                              className={cx('flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs', r.users.includes(me.id) ? 'border-neon/60 bg-neon/10 text-ink' : 'border-line bg-surface-2 text-muted hover:border-line-strong')}
                            >
                              <span>{r.emoji}</span>{r.count}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                    {canWrite && editing?.id !== m.id && (
                      <div className="absolute end-3 -top-3 hidden items-center gap-0.5 rounded-lg border border-line bg-surface p-0.5 shadow-2 group-hover:flex group-focus-within:flex">
                        <Popover.Root>
                          <Popover.Trigger aria-label={t('live.call.react')} className="rounded-md p-1.5 text-muted hover:bg-surface-2 hover:text-ink"><SmilePlus size={15} /></Popover.Trigger>
                          <Popover.Portal>
                            <Popover.Content side="top" align="end" sideOffset={6} className="z-60 grid grid-cols-6 gap-0.5 rounded-xl border border-line-strong bg-surface p-1.5 shadow-3">
                              {LIVE_REACTIONS.map((e) => <Popover.Close key={e} onClick={() => void react(m, e)} className="grid size-9 place-items-center rounded-lg text-xl hover:bg-surface-2">{e}</Popover.Close>)}
                            </Popover.Content>
                          </Popover.Portal>
                        </Popover.Root>
                        <button onClick={() => { setReplyTo(m); input.current?.focus(); }} aria-label={t('live.chat.reply')} className="rounded-md p-1.5 text-muted hover:bg-surface-2 hover:text-ink"><CornerUpLeft size={15} /></button>
                        {mine && <button onClick={() => setEditing({ id: m.id, body: m.body })} aria-label={t('live.chat.edit')} className="rounded-md p-1.5 text-muted hover:bg-surface-2 hover:text-ink"><Pencil size={15} /></button>}
                        {(mine || moderator) && <button onClick={() => setRemoving(m.id)} aria-label={t('live.chat.delete')} className="rounded-md p-1.5 text-negative hover:bg-surface-2"><Trash2 size={15} /></button>}
                      </div>
                    )}
                  </div>
                </Fragment>
              );
            })}
          </>
        )}
      </div>

      {pill && (
        <button onClick={() => { atBottom.current = true; setPill(false); scroller.current?.scrollTo({ top: scroller.current.scrollHeight, behavior: 'smooth' }); }} className="mx-auto -mt-12 mb-2 flex items-center gap-1.5 rounded-full bg-neon px-3 py-1.5 text-xs font-semibold text-black shadow-3">
          <ArrowDown size={14} />{t('live.chat.newMessages')}
        </button>
      )}

      <Typing names={names} />
      <div className="shrink-0 px-4 pb-4">
        {canWrite ? (
          <form onSubmit={(e) => { e.preventDefault(); void send(); }} className="rounded-2xl border border-line bg-surface-2/60 focus-within:border-line-strong">
            {replyTo && (
              <div className="flex items-center gap-2 border-b border-line px-3 py-1.5 text-xs text-muted">
                <CornerUpLeft size={12} /><span className="truncate">{t('live.chat.replyingTo', { name: replyTo.author.name })}</span>
                <button type="button" onClick={() => setReplyTo(null)} aria-label={t('live.chat.cancel')} className="ms-auto text-subtle hover:text-ink"><X size={14} /></button>
              </div>
            )}
            <div className="flex items-end gap-2 p-2">
              <textarea
                ref={input}
                value={text}
                onChange={(e) => onType(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void send(); } }}
                rows={1}
                maxLength={4000}
                placeholder={t('live.chat.placeholder', { channel: channel.name })}
                aria-label={t('live.chat.placeholder', { channel: channel.name })}
                className="max-h-40 min-h-10 flex-1 resize-none bg-transparent px-2 py-2 text-[0.9375rem] outline-none placeholder:text-subtle field-sizing-content"
              />
              <button type="submit" disabled={!text.trim() || sending} aria-label={t('live.call.send')} className="grid size-10 shrink-0 place-items-center rounded-xl bg-neon text-black transition disabled:opacity-30">
                {sending ? <Loader2 size={16} className="animate-spin" /> : <SendHorizontal size={17} className="flip-rtl" />}
              </button>
            </div>
          </form>
        ) : (
          <div className="flex items-center justify-between gap-3 rounded-2xl border border-line bg-surface-2/60 px-4 py-3 text-sm text-muted">
            {t('live.chat.readOnly')}{joinAction}
          </div>
        )}
      </div>

      <ConfirmDialog
        open={!!removing} onOpenChange={(v) => { if (!v) setRemoving(null); }} onConfirm={() => void remove()}
        spec={{ title: t('live.chat.delete'), danger: true, confirmLabel: t('live.chat.delete') }}
      />
    </div>
  );
}
