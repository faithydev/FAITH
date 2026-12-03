'use client';

import { ConfirmDialog, Modal, toast, useErrorMessage } from '@/components/ui/client';
import { buttonClass, cx } from '@/components/ui/primitives';
import { Link, useRouter } from '@/i18n/navigation';
import { clientApi } from '@/lib/client';
import { realtime, sendRealtime, useReconnect, useRealtimeStatus, useTopic } from '@/lib/realtime';
import { LiveKitRoom, RoomAudioRenderer } from '@livekit/components-react';
import { ArrowLeft, Hash, Loader2, Lock, Menu, MoreVertical, Plus, Radio, Trash2, Users, Video, Volume2, X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Popover } from 'radix-ui';
import { useCallback, useEffect, useState } from 'react';
import { mediaError, roomOptions, StartAudioBanner } from '../call';
import { ChatView } from './chat-view';
import { VoiceDock, VoiceLobby, VoiceRoster, VoiceStage, type Person } from './voice';

type Channel = { id: string; name: string; kind: 'CHAT' | 'VOICE'; topic: string | null; position: number; unread: boolean };
type Stream = { id: string; title: string; status: string; startedAt: string | null; scheduledAt: string | null; host: { id: string; name: string } };
export type Space = {
  community: { id: string; slug: string; name: string; description: string; visibility: 'PUBLIC' | 'PRIVATE'; ownerId: string; product: { slug: string } | null; memberCount: number };
  me: { id: string; member: boolean; moderator: boolean; canRead: boolean };
  media: boolean;
  channels: Channel[];
  streams: Stream[];
  meetings: { code: string; title: string; scheduledAt: string | null; startedAt: string | null; host: { name: string } }[];
};
type Voice = { channelId: string; url: string; token: string };

const sortChannels = (list: Channel[]) => [...list].sort((a, b) => a.position - b.position);

/**
 * A community as a Discord-style space: text channels with live chat, voice rooms to drop into,
 * who is online, and the community's broadcasts and meetings. Voice stays connected while the
 * person reads other channels.
 */
export function SpaceApp({ space, me, locale, initial }: { space: Space; me: { id: string; name: string }; locale: string; initial?: string }) {
  const t = useTranslations();
  const router = useRouter();
  const errorMessage = useErrorMessage();
  const status = useRealtimeStatus();
  const c = space.community;
  const [channels, setChannels] = useState(sortChannels(space.channels));
  const [active, setActive] = useState(() => channels.find((x) => x.id === initial)?.id ?? channels.find((x) => x.kind === 'CHAT')?.id ?? null);
  const [online, setOnline] = useState<Person[]>([]);
  const [voiceMap, setVoiceMap] = useState<Record<string, Person[]>>({});
  const [streams, setStreams] = useState(space.streams);
  const [voice, setVoice] = useState<Voice | null>(null);
  const [joining, setJoining] = useState(false);
  const [drawer, setDrawer] = useState(false);
  const [showMembers, setShowMembers] = useState(false);
  const [newChannel, setNewChannel] = useState<'CHAT' | 'VOICE' | null>(null);
  const [form, setForm] = useState({ name: '', topic: '' });
  const [deleting, setDeleting] = useState<Channel | null>(null);
  const [goLive, setGoLive] = useState(false);
  const [liveTitle, setLiveTitle] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => { realtime()?.expect(me.id); }, [me.id]);

  const current = channels.find((x) => x.id === active) ?? null;
  const select = (id: string) => {
    setActive(id);
    setDrawer(false);
    setChannels((list) => list.map((x) => (x.id === id ? { ...x, unread: false } : x)));
    const url = new URL(window.location.href);
    url.searchParams.set('c', id);
    window.history.replaceState(window.history.state, '', url);
  };

  useTopic(space.me.canRead ? `community:${c.id}` : null, (type, data) => {
    switch (type) {
      case 'presence.snapshot': {
        const d = data as { online: Person[]; voice: Record<string, Person[]> };
        setOnline(d.online);
        setVoiceMap(d.voice);
        break;
      }
      case 'presence.join':
        setOnline((o) => (o.some((p) => p.id === (data as Person).id) ? o : [...o, data as Person]));
        break;
      case 'presence.leave':
        setOnline((o) => o.filter((p) => p.id !== (data as { id: string }).id));
        break;
      case 'voice.state':
        setVoiceMap(data as Record<string, Person[]>);
        break;
      case 'channel.activity': {
        const d = data as { channelId: string; authorId: string };
        if (d.authorId !== me.id) setChannels((list) => list.map((x) => (x.id === d.channelId && x.id !== active ? { ...x, unread: true } : x)));
        break;
      }
      case 'channel.created':
        setChannels((list) => (list.some((x) => x.id === (data as Channel).id) ? list : sortChannels([...list, data as Channel])));
        break;
      case 'channel.updated':
        setChannels((list) => list.map((x) => (x.id === (data as Channel).id ? { ...x, ...(data as Channel) } : x)));
        break;
      case 'channel.deleted':
        setChannels((list) => list.filter((x) => x.id !== (data as { id: string }).id));
        break;
      case 'live.started':
        setStreams((s) => [data as Stream, ...s.filter((x) => x.id !== (data as Stream).id)]);
        toast.success(`${t('live.space.liveNow')}: ${(data as Stream).title}`);
        break;
      case 'live.ended':
        setStreams((s) => s.filter((x) => x.id !== (data as { id: string }).id));
        break;
      case '$revoked':
        router.refresh();
        break;
    }
  });

  // The server forgets who sits in voice when the socket drops; say it again on reconnect.
  useReconnect(() => { if (voice) sendRealtime({ t: 'voice', channelId: voice.channelId }); });

  const joinVoice = async (channelId: string) => {
    setJoining(true);
    try {
      const pass = await clientApi<{ url: string; token: string }>(`/channels/${channelId}/voice`, { body: {} });
      setVoice({ channelId, url: pass.url, token: pass.token });
      sendRealtime({ t: 'voice', channelId });
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setJoining(false);
    }
  };
  const leaveVoice = useCallback(() => {
    setVoice(null);
    sendRealtime({ t: 'voice', channelId: null });
  }, []);

  const createChannel = async () => {
    if (!newChannel) return;
    setBusy(true);
    try {
      const ch = await clientApi<Channel>(`/communities/${c.id}/channels`, { body: { name: form.name, kind: newChannel, topic: form.topic || undefined } });
      setChannels((list) => (list.some((x) => x.id === ch.id) ? list : sortChannels([...list, { ...ch, unread: false }])));
      setNewChannel(null);
      setForm({ name: '', topic: '' });
      select(ch.id);
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const removeChannel = async () => {
    if (!deleting) return;
    try {
      await clientApi(`/channels/${deleting.id}`, { method: 'DELETE' });
      setChannels((list) => list.filter((x) => x.id !== deleting.id));
      if (active === deleting.id) setActive(channels.find((x) => x.kind === 'CHAT' && x.id !== deleting.id)?.id ?? null);
      if (voice?.channelId === deleting.id) leaveVoice();
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setDeleting(null);
    }
  };

  const startMeeting = async () => {
    setBusy(true);
    try {
      const m = await clientApi<{ code: string }>('/meetings', { body: { title: c.name, communityId: c.id } });
      router.push(`/meet/${m.code}`);
    } catch (e) {
      toast.error(errorMessage(e));
      setBusy(false);
    }
  };

  const createStream = async () => {
    setBusy(true);
    try {
      const s = await clientApi<{ id: string }>('/streams', { body: { title: liveTitle || c.name, communityId: c.id } });
      router.push(`/studio/${s.id}`);
    } catch (e) {
      toast.error(errorMessage(e));
      setBusy(false);
    }
  };

  const join = async () => {
    try {
      await clientApi(`/communities/${c.slug}/join`, { body: {} });
      router.refresh();
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };

  const chats = channels.filter((x) => x.kind === 'CHAT');
  const rooms = channels.filter((x) => x.kind === 'VOICE');
  const live = streams.filter((s) => s.status === 'LIVE');
  const upcoming = streams.filter((s) => s.status === 'SCHEDULED');
  const voiceChannel = channels.find((x) => x.id === voice?.channelId) ?? null;

  if (!space.me.canRead) {
    return (
      <div className="grid min-h-svh place-items-center bg-black px-4 text-center text-white">
        <div className="max-w-md">
          <Lock className="mx-auto text-muted" size={32} />
          <h1 className="mt-4 font-display text-2xl font-semibold">{t('live.space.membersOnly')}</h1>
          <p className="mt-2 text-muted">{t('live.space.membersOnlyBody')}</p>
          <div className="mt-6 flex justify-center gap-2">
            {c.product && <Link href={`/marketplace/${c.product.slug}`} className={buttonClass('primary', 'md')}>{t('communities.getAccess')}</Link>}
            <Link href={`/communities/${c.slug}`} className={buttonClass('secondary', 'md')}>{t('live.common.back')}</Link>
          </div>
        </div>
      </div>
    );
  }

  const sectionTitle = (label: string, kind?: 'CHAT' | 'VOICE') => (
    <div className="mt-4 mb-1 flex items-center justify-between px-2">
      <p className="text-[0.68rem] font-semibold tracking-wider text-subtle uppercase">{label}</p>
      {kind && space.me.moderator && (
        <button onClick={() => setNewChannel(kind)} aria-label={t('live.space.newChannel')} className="rounded p-0.5 text-subtle hover:text-ink"><Plus size={15} /></button>
      )}
    </div>
  );

  const sidebar = (
    <div className="flex h-full flex-col">
      <div className="flex h-12 shrink-0 items-center gap-2 border-b border-line px-3">
        <Link href={`/communities/${c.slug}`} aria-label={t('live.common.back')} className="rounded-md p-1 text-subtle hover:text-ink"><ArrowLeft size={17} className="flip-rtl" /></Link>
        <p className="min-w-0 flex-1 truncate font-semibold">{c.name}</p>
        {c.visibility === 'PRIVATE' && <Lock size={14} className="text-subtle" />}
        {space.me.moderator && (
          <Popover.Root>
            <Popover.Trigger aria-label={t('live.call.moreOptions')} className="rounded-md p-1 text-subtle hover:text-ink"><MoreVertical size={17} /></Popover.Trigger>
            <Popover.Portal>
              <Popover.Content align="end" sideOffset={6} className="z-60 w-56 rounded-xl border border-line-strong bg-surface p-1 shadow-3">
                <Popover.Close onClick={() => setGoLive(true)} className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-sm hover:bg-surface-2"><Radio size={15} className="text-[#ff3b3b]" />{t('live.stream.goLive')}</Popover.Close>
                <Popover.Close onClick={() => void startMeeting()} className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-sm hover:bg-surface-2"><Video size={15} />{t('live.space.startMeeting')}</Popover.Close>
              </Popover.Content>
            </Popover.Portal>
          </Popover.Root>
        )}
      </div>
      <nav aria-label={t('live.space.channels')} className="min-h-0 flex-1 overflow-y-auto px-2 pb-3">
        {(live.length > 0 || upcoming.length > 0 || space.meetings.length > 0) && (
          <>
            {sectionTitle(t('live.space.liveNow'))}
            {live.map((s) => (
              <Link key={s.id} href={`/live/${s.id}`} className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-sm hover:bg-surface-2">
                <span className="live-dot shrink-0" /><span className="truncate">{s.title}</span>
              </Link>
            ))}
            {upcoming.map((s) => (
              <Link key={s.id} href={`/live/${s.id}`} className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-sm text-muted hover:bg-surface-2">
                <Radio size={14} className="shrink-0" /><span className="truncate">{s.title}</span>
              </Link>
            ))}
            {space.meetings.map((m) => (
              <Link key={m.code} href={`/meet/${m.code}`} className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-sm text-muted hover:bg-surface-2">
                <Video size={14} className="shrink-0" /><span className="truncate">{m.title}</span>
              </Link>
            ))}
          </>
        )}
        {sectionTitle(t('live.space.channels'), 'CHAT')}
        {chats.map((ch) => (
          <div key={ch.id} className="group relative">
            <button
              onClick={() => select(ch.id)}
              className={cx('flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-start text-sm transition',
                active === ch.id ? 'bg-surface-3 text-ink' : ch.unread ? 'font-semibold text-ink hover:bg-surface-2' : 'text-muted hover:bg-surface-2 hover:text-ink')}
            >
              <Hash size={16} className="shrink-0 text-subtle" /><span className="truncate">{ch.name}</span>
              {ch.unread && active !== ch.id && <span className="ms-auto size-2 shrink-0 rounded-full bg-neon" aria-label={t('live.chat.newMessages')} />}
            </button>
            {space.me.moderator && chats.length > 1 && (
              <button onClick={() => setDeleting(ch)} aria-label={t('live.space.deleteChannel')} className="absolute end-1 top-1/2 hidden -translate-y-1/2 rounded p-1 text-subtle group-hover:block hover:text-negative"><Trash2 size={13} /></button>
            )}
          </div>
        ))}
        {sectionTitle(t('live.space.voice'), 'VOICE')}
        {rooms.map((ch) => (
          <div key={ch.id} className="group relative">
            <button
              onClick={() => select(ch.id)}
              className={cx('flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-start text-sm transition', active === ch.id ? 'bg-surface-3 text-ink' : 'text-muted hover:bg-surface-2 hover:text-ink')}
            >
              <Volume2 size={16} className={cx('shrink-0', voice?.channelId === ch.id ? 'text-neon' : 'text-subtle')} /><span className="truncate">{ch.name}</span>
            </button>
            {space.me.moderator && (
              <button onClick={() => setDeleting(ch)} aria-label={t('live.space.deleteChannel')} className="absolute end-1 top-1/2 hidden -translate-y-1/2 rounded p-1 text-subtle group-hover:block hover:text-negative"><Trash2 size={13} /></button>
            )}
            <VoiceRoster compact people={voiceMap[ch.id] ?? []} />
          </div>
        ))}
      </nav>
      {voice && voiceChannel && <VoiceDock name={voiceChannel.name} onLeave={leaveVoice} onOpen={() => select(voiceChannel.id)} />}
      <div className="flex items-center gap-2 border-t border-line px-3 py-2.5 text-xs text-subtle">
        <span className={cx('size-2 rounded-full', status === 'open' ? 'bg-positive' : status === 'offline' ? 'bg-warning' : 'bg-subtle')} />
        <span className="truncate">{me.name}</span>
      </div>
    </div>
  );

  const members = (
    <div className="h-full overflow-y-auto p-3">
      <p className="mb-2 px-1 text-[0.68rem] font-semibold tracking-wider text-subtle uppercase">{t('live.space.online', { count: online.length })}</p>
      <ul className="space-y-0.5">
        {online.map((p) => (
          <li key={p.id} className="flex items-center gap-2 rounded-lg px-1.5 py-1.5 text-sm">
            <span className="relative"><span className="grid size-8 place-items-center rounded-full bg-surface-3 text-[0.7rem] font-semibold">{p.name.slice(0, 2).toUpperCase()}</span><span className="absolute -end-0.5 -bottom-0.5 size-3 rounded-full border-2 border-[#050505] bg-positive" /></span>
            <span className="truncate">{p.name}</span>
          </li>
        ))}
      </ul>
      <p className="mt-4 px-1 text-xs text-subtle">{t('live.space.members', { count: c.memberCount })}</p>
    </div>
  );

  return (
    <LiveKitRoom
      serverUrl={voice?.url}
      token={voice?.token}
      connect={!!voice}
      audio={!!voice}
      video={false}
      options={roomOptions}
      onDisconnected={() => { if (voice) leaveVoice(); }}
      onError={() => mediaError(t('errors.MEDIA_SERVER_ERROR'))}
      className="contents"
    >
      {voice && <RoomAudioRenderer />}
      {voice && <StartAudioBanner />}
      <div className="flex h-svh bg-[#050505] text-ink">
        <aside className="hidden w-64 shrink-0 border-e border-line bg-[#0a0a0a] md:block">{sidebar}</aside>
        {drawer && (
          <div className="fixed inset-0 z-50 flex md:hidden">
            <div className="w-72 max-w-[85vw] border-e border-line bg-[#0a0a0a]">{sidebar}</div>
            <button aria-label={t('common.close')} className="flex-1 bg-black/60" onClick={() => setDrawer(false)} />
          </div>
        )}
        <main className="relative flex min-w-0 flex-1 flex-col">
          <div className="flex h-11 shrink-0 items-center gap-2 border-b border-line px-2 md:hidden">
            <button onClick={() => setDrawer(true)} aria-label={t('nav.menu')} className="rounded-md p-1.5 text-muted"><Menu size={18} /></button>
            <p className="min-w-0 flex-1 truncate text-sm font-semibold">{c.name}</p>
            <button onClick={() => setShowMembers((v) => !v)} aria-label={t('live.space.online', { count: online.length })} className="rounded-md p-1.5 text-muted"><Users size={18} /></button>
          </div>
          <div className="min-h-0 flex-1">
            {!current ? null : current.kind === 'CHAT' ? (
              <ChatView
                key={current.id}
                channel={current}
                me={me}
                canWrite={space.me.member}
                moderator={space.me.moderator}
                locale={locale}
                onRead={() => setChannels((list) => list.map((x) => (x.id === current.id ? { ...x, unread: false } : x)))}
                joinAction={c.visibility === 'PUBLIC' ? <button onClick={() => void join()} className={buttonClass('primary', 'sm')}>{t('communities.join')}</button> : undefined}
              />
            ) : voice?.channelId === current.id ? (
              <VoiceStage name={current.name} onLeave={leaveVoice} />
            ) : (
              <VoiceLobby
                name={current.name} people={voiceMap[current.id] ?? []} media={space.media}
                canJoin={space.me.member} busy={joining}
                onJoin={() => { if (voice) leaveVoice(); void joinVoice(current.id); }}
              />
            )}
          </div>
        </main>
        <aside className="hidden w-60 shrink-0 border-s border-line bg-[#0a0a0a] lg:block">{members}</aside>
        {showMembers && (
          <div className="fixed inset-0 z-50 flex justify-end lg:hidden">
            <button aria-label={t('common.close')} className="flex-1 bg-black/60" onClick={() => setShowMembers(false)} />
            <div className="relative w-64 border-s border-line bg-[#0a0a0a]">
              <button onClick={() => setShowMembers(false)} aria-label={t('common.close')} className="absolute end-2 top-2 text-subtle"><X size={17} /></button>
              {members}
            </div>
          </div>
        )}
      </div>

      <Modal open={!!newChannel} onOpenChange={(v) => { if (!v) setNewChannel(null); }} title={t('live.space.newChannel')}>
        <form onSubmit={(e) => { e.preventDefault(); void createChannel(); }} className="space-y-4">
          <div className="grid grid-cols-2 gap-2">
            {(['CHAT', 'VOICE'] as const).map((k) => (
              <button type="button" key={k} onClick={() => setNewChannel(k)} className={cx('flex items-center gap-2 rounded-xl border p-3 text-sm', newChannel === k ? 'border-neon bg-neon/5' : 'border-line')}>
                {k === 'CHAT' ? <Hash size={16} /> : <Volume2 size={16} />}{k === 'CHAT' ? t('live.space.kindChat') : t('live.space.kindVoice')}
              </button>
            ))}
          </div>
          <label className="block">
            <span className="mb-1.5 block text-[0.8125rem] font-medium text-muted">{t('live.space.channelName')}</span>
            <input required maxLength={60} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="fx-input" />
          </label>
          {newChannel === 'CHAT' && (
            <label className="block">
              <span className="mb-1.5 block text-[0.8125rem] font-medium text-muted">{t('live.space.topic')}</span>
              <input maxLength={200} value={form.topic} onChange={(e) => setForm({ ...form, topic: e.target.value })} className="fx-input" />
            </label>
          )}
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setNewChannel(null)} className={buttonClass('secondary', 'md')}>{t('common.cancel')}</button>
            <button type="submit" disabled={busy || !form.name.trim()} className={buttonClass('primary', 'md')}>{busy && <Loader2 size={15} className="animate-spin" />}{t('common.create')}</button>
          </div>
        </form>
      </Modal>

      <Modal open={goLive} onOpenChange={setGoLive} title={t('live.stream.new')}>
        <form onSubmit={(e) => { e.preventDefault(); void createStream(); }} className="space-y-4">
          <label className="block">
            <span className="mb-1.5 block text-[0.8125rem] font-medium text-muted">{t('live.stream.titleLabel')}</span>
            <input required maxLength={120} value={liveTitle} onChange={(e) => setLiveTitle(e.target.value)} className="fx-input" />
          </label>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setGoLive(false)} className={buttonClass('secondary', 'md')}>{t('common.cancel')}</button>
            <button type="submit" disabled={busy || !liveTitle.trim()} className={buttonClass('primary', 'md')}>{busy && <Loader2 size={15} className="animate-spin" />}{t('live.stream.studio')}</button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={!!deleting} onOpenChange={(v) => { if (!v) setDeleting(null); }} onConfirm={() => void removeChannel()}
        spec={{ title: t('live.space.deleteChannel'), body: deleting ? t('live.space.deleteConfirm', { name: deleting.name }) : undefined, danger: true, confirmLabel: t('common.delete') }}
      />
    </LiveKitRoom>
  );
}
