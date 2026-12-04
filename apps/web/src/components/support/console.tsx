'use client';

import { toast, useErrorMessage } from '@/components/ui/client';
import { Badge, Button, cx, fieldClass } from '@/components/ui/primitives';
import { clientApi } from '@/lib/client';
import { Bot, Headset, Loader2, Send, UserRound } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';

type Row = {
  id: string; status: string; name: string | null; contact: string | null; locale: string; guest: boolean; lastMessageAt: string; rating: number | null;
  user: { email: string; profile: { displayName: string; username: string } | null } | null;
  assignedTo: { id: string; profile: { displayName: string } | null } | null;
  last: { author: string; body: string; createdAt: string } | null;
};
type Message = { id: string; author: string; body: string; createdAt: string; name: string | null };
type Detail = Row & { messages: Message[]; typing: boolean; user: (Row['user'] & { id: string; createdAt: string }) | null };
type Agent = { id: string; name: string; email: string; roles: string[]; open: number };
type Stats = { waiting: number; active: number; closedWeek: number; avgRating: number | null; ratedWeek: number };

const TABS = ['OPEN', 'MINE', 'BOT', 'CLOSED'] as const;

/**
 * The team's live chat console. The queue and the open chat refresh by themselves; a dispatcher
 * also sees who is free and hands chats over.
 */
export function SupportConsole({ me, dispatcher, initialChat }: { me: string; dispatcher: boolean; initialChat?: string }) {
  const t = useTranslations();
  const errorMessage = useErrorMessage();
  const [tab, setTab] = useState<(typeof TABS)[number]>('OPEN');
  const [rows, setRows] = useState<Row[]>([]);
  const [stats, setStats] = useState<Stats | null>(null);
  const [agents, setAgents] = useState<Agent[]>([]);
  const [selected, setSelected] = useState<string | null>(initialChat ?? null);
  const [detail, setDetail] = useState<Detail | null>(null);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const list = useRef<HTMLDivElement>(null);

  const loadQueue = useCallback(async () => {
    const q = tab === 'OPEN' ? '' : `?status=${tab}`;
    const [r, s] = await Promise.all([clientApi<Row[]>(`/admin/support/chats${q}`), clientApi<Stats>('/admin/support/stats')]);
    setRows(r);
    setStats(s);
  }, [tab]);

  const loadChat = useCallback(async () => {
    if (!selected) return;
    setDetail(await clientApi<Detail>(`/admin/support/chats/${selected}`));
  }, [selected]);

  useEffect(() => {
    void loadQueue().catch(() => {});
    const id = window.setInterval(() => void loadQueue().catch(() => {}), 5000);
    return () => window.clearInterval(id);
  }, [loadQueue]);

  useEffect(() => {
    if (!dispatcher) return;
    clientApi<Agent[]>('/admin/support/agents').then(setAgents).catch(() => {});
  }, [dispatcher, rows.length]);

  useEffect(() => {
    if (!selected) return;
    void loadChat().catch(() => {});
    const id = window.setInterval(() => void loadChat().catch(() => {}), 3000);
    return () => window.clearInterval(id);
  }, [selected, loadChat]);

  useEffect(() => {
    list.current?.scrollTo({ top: list.current.scrollHeight });
  }, [detail?.messages.length]);

  async function run(path: string, body: unknown = {}) {
    if (!selected) return;
    setBusy(true);
    try {
      await clientApi(`/admin/support/chats/${selected}/${path}`, { body });
      await Promise.all([loadChat(), loadQueue()]);
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function send(e: FormEvent) {
    e.preventDefault();
    if (!text.trim()) return;
    await run('messages', { body: text.trim() });
    setText('');
  }

  const who = (r: Row) => r.user?.profile?.displayName ?? r.name ?? (r.guest ? t('admin.chats.guest') : r.user?.email ?? '—');

  return (
    <div className="space-y-4">
      {stats && (
        <div className="flex flex-wrap gap-2 text-sm">
          <Badge tone="warning">{t('admin.chats.waitingCount', { n: stats.waiting })}</Badge>
          <Badge tone="accent">{t('admin.chats.activeCount', { n: stats.active })}</Badge>
          <Badge>{t('admin.chats.closedWeek', { n: stats.closedWeek })}</Badge>
          {stats.avgRating !== null && <Badge tone="positive">{t('admin.chats.rating', { r: stats.avgRating.toFixed(1), n: stats.ratedWeek })}</Badge>}
        </div>
      )}
      <div className="grid gap-4 lg:grid-cols-[20rem_1fr]">
        <div className="card overflow-hidden">
          <div className="flex border-b border-line">
            {TABS.map((x) => (
              <button key={x} type="button" onClick={() => setTab(x)} className={cx('flex-1 px-2 py-2.5 text-xs font-medium', tab === x ? 'text-ink shadow-[inset_0_-2px_0_var(--accent)]' : 'text-muted')}>{t(`admin.chats.tabs.${x}`)}</button>
            ))}
          </div>
          <ul className="max-h-[60vh] divide-y divide-line overflow-y-auto">
            {rows.length === 0 && <li className="p-4 text-sm text-muted">{t('admin.chats.empty')}</li>}
            {rows.map((r) => (
              <li key={r.id}>
                <button type="button" onClick={() => setSelected(r.id)} className={cx('block w-full p-3 text-start text-sm hover:bg-surface-2/60', selected === r.id && 'bg-surface-2')}>
                  <span className="flex items-center justify-between gap-2">
                    <span className="truncate font-medium">{who(r)}</span>
                    <Badge tone={r.status === 'WAITING' ? 'warning' : r.status === 'ACTIVE' ? 'accent' : 'neutral'}>{t(`admin.chats.status.${r.status}`)}</Badge>
                  </span>
                  <span className="mt-0.5 block truncate text-xs text-muted">{r.last?.body ?? ''}</span>
                  {r.assignedTo && <span className="mt-0.5 block text-[0.7rem] text-subtle">→ {r.assignedTo.profile?.displayName ?? ''}</span>}
                </button>
              </li>
            ))}
          </ul>
        </div>

        <div className="card flex min-h-[28rem] flex-col">
          {!detail ? <p className="m-auto p-6 text-sm text-muted">{t('admin.chats.pick')}</p> : (
            <>
              <header className="flex flex-wrap items-center gap-2 border-b border-line p-3">
                <span className="min-w-0 flex-1">
                  <span className="block font-medium">{who(detail)}</span>
                  <span className="block truncate text-xs text-muted">
                    {detail.user ? `${detail.user.email} · @${detail.user.profile?.username ?? ''}` : [detail.contact, t('admin.chats.guest')].filter(Boolean).join(' · ')} · {detail.locale}
                  </span>
                </span>
                {detail.status !== 'CLOSED' && (detail.status !== 'ACTIVE' || detail.assignedTo?.id !== me) && (
                  <Button size="sm" onClick={() => run('accept')} disabled={busy}><Headset size={14} />{t('admin.chats.accept')}</Button>
                )}
                {dispatcher && detail.status !== 'CLOSED' && agents.length > 0 && (
                  <select
                    aria-label={t('admin.chats.assign')} defaultValue="" className={cx(fieldClass.input, 'w-auto py-1.5 text-sm')}
                    onChange={(e) => { if (e.target.value) void run('assign', { agentId: e.target.value }); e.target.value = ''; }}
                  >
                    <option value="">{t('admin.chats.assign')}</option>
                    {agents.map((a) => <option key={a.id} value={a.id}>{a.name} ({a.open})</option>)}
                  </select>
                )}
                {detail.status !== 'CLOSED' && <Button size="sm" variant="ghost" onClick={() => run('close')} disabled={busy}>{t('admin.chats.close')}</Button>}
              </header>
              <div ref={list} className="flex-1 space-y-2.5 overflow-y-auto p-4">
                {detail.messages.map((m) => (
                  m.author === 'SYSTEM' ? <p key={m.id} className="text-center text-xs text-subtle">{m.body}</p> : (
                    <div key={m.id} className={cx('flex', m.author === 'USER' ? 'justify-start' : 'justify-end')}>
                      <div className={cx('max-w-[80%] rounded-2xl px-3 py-2 text-sm whitespace-pre-wrap', m.author === 'USER' ? 'bg-surface-2' : m.author === 'AGENT' ? 'bg-neon text-black' : 'border border-line')}>
                        <span className="mb-0.5 flex items-center gap-1 text-[0.7rem] opacity-70">
                          {m.author === 'BOT' ? <Bot size={11} /> : m.author === 'AGENT' ? <Headset size={11} /> : <UserRound size={11} />}
                          {m.author === 'AGENT' ? m.name ?? '' : t(`admin.chats.author.${m.author}`)} · {new Date(m.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                        </span>
                        {m.body}
                      </div>
                    </div>
                  )
                ))}
                {detail.typing && <p className="flex items-center justify-end gap-1.5 text-xs text-subtle"><Loader2 size={12} className="animate-spin" />{t('admin.chats.botTyping')}</p>}
              </div>
              {detail.status !== 'CLOSED' && (
                <form onSubmit={send} className="flex items-end gap-2 border-t border-line p-3">
                  <textarea
                    aria-label={t('admin.chats.reply')} placeholder={t('admin.chats.reply')} rows={2} value={text} maxLength={2000} onChange={(e) => setText(e.target.value)}
                    onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); void send(e); } }}
                    className={cx(fieldClass.input, 'flex-1 resize-none')}
                  />
                  <Button type="submit" disabled={busy || !text.trim()} aria-label={t('admin.chats.send')}><Send size={15} /></Button>
                </form>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
