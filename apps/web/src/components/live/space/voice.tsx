'use client';

import { buttonClass, cx } from '@/components/ui/primitives';
import { useConnectionState, useLocalParticipant } from '@livekit/components-react';
import { ConnectionState } from 'livekit-client';
import { Loader2, Mic, MicOff, PhoneOff, Signal, Volume2 } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { Avatar, ControlBar, People, Reactions, ReconnectingBanner, SidePanel, Stage, useSignals, type Panel } from '../call';

export type Person = { id: string; name: string };

/** Who sits in a voice room, shown before joining it and in the channel list. */
export function VoiceRoster({ people, compact }: { people: Person[]; compact?: boolean }) {
  if (people.length === 0) return null;
  return (
    <ul className={cx(compact ? 'ms-7 space-y-0.5 pb-1' : 'flex flex-wrap justify-center gap-4')}>
      {people.map((p) => (
        <li key={p.id} className={cx('flex items-center gap-2', compact ? 'text-xs text-muted' : 'flex-col text-sm')}>
          <Avatar name={p.name} size={compact ? 'sm' : 'md'} />
          <span className="max-w-32 truncate">{p.name}</span>
        </li>
      ))}
    </ul>
  );
}

/** The voice room as the main view: cameras and shared screens, with call controls. */
export function VoiceStage({ name, onLeave }: { name: string; onLeave: () => void }) {
  const t = useTranslations();
  const signals = useSignals();
  const { localParticipant } = useLocalParticipant();
  const [panel, setPanel] = useState<Panel>(null);
  const state = useConnectionState();
  return (
    <div className="flex h-full min-h-0 flex-col gap-2 bg-black p-2 text-white sm:p-3">
      <header className="flex h-9 shrink-0 items-center gap-2 px-1">
        <Volume2 size={17} className="text-neon" />
        <h1 className="truncate font-semibold">{name}</h1>
        {state === ConnectionState.Connecting && <Loader2 size={14} className="animate-spin text-subtle" />}
      </header>
      <div className="relative flex min-h-0 flex-1 gap-3">
        <div className="relative min-h-0 min-w-0 flex-1">
          <ReconnectingBanner />
          <Stage hands={signals.hands} />
          <Reactions items={signals.floating} />
        </div>
        {panel === 'people' && <SidePanel title={t('live.call.people')} onClose={() => setPanel(null)}><People hands={signals.hands} /></SidePanel>}
      </div>
      <ControlBar
        panel={panel} setPanel={setPanel} chat={false}
        hand={!!signals.hands[localParticipant.identity]} setHand={signals.setHand} react={signals.react} onLeave={onLeave}
      />
    </div>
  );
}

/** Before joining: who is inside, and the button to come in. */
export function VoiceLobby({ name, people, onJoin, busy, canJoin, media }: {
  name: string; people: Person[]; onJoin: () => void; busy: boolean; canJoin: boolean; media: boolean;
}) {
  const t = useTranslations();
  return (
    <div className="grid h-full place-items-center p-6 text-center">
      <div className="max-w-md">
        <span className="mx-auto grid size-16 place-items-center rounded-full bg-surface-2"><Volume2 size={28} className="text-neon" /></span>
        <h1 className="mt-4 font-display text-2xl font-semibold">{name}</h1>
        <div className="mt-6">{people.length > 0 ? <VoiceRoster people={people} /> : <p className="text-sm text-muted">{t('live.space.voiceEmpty')}</p>}</div>
        {!media ? <p className="mt-6 text-sm text-warning">{t('live.common.noMediaBody')}</p> : canJoin ? (
          <button onClick={onJoin} disabled={busy} className={buttonClass('primary', 'lg', 'mt-8')}>{busy && <Loader2 size={16} className="animate-spin" />}{t('live.space.join')}</button>
        ) : <p className="mt-6 text-sm text-muted">{t('live.space.joinToTalk')}</p>}
      </div>
    </div>
  );
}

/** The strip at the foot of the channel list while connected, as in Discord: stay in voice while reading chat. */
export function VoiceDock({ name, onLeave, onOpen }: { name: string; onLeave: () => void; onOpen: () => void }) {
  const t = useTranslations();
  const state = useConnectionState();
  const { localParticipant, isMicrophoneEnabled } = useLocalParticipant();
  const connected = state === ConnectionState.Connected;
  return (
    <div className="border-t border-line bg-surface-2/50 p-2.5">
      <div className="flex items-center gap-2">
        <button onClick={onOpen} className="min-w-0 flex-1 text-start">
          <span className={cx('flex items-center gap-1.5 text-xs font-semibold', connected ? 'text-positive' : 'text-warning')}>
            <Signal size={13} />{connected ? t('live.space.inVoice') : t('live.common.connecting')}
          </span>
          <span className="block truncate text-xs text-muted">{name}</span>
        </button>
        <button
          onClick={() => void localParticipant.setMicrophoneEnabled(!isMicrophoneEnabled)}
          aria-label={isMicrophoneEnabled ? t('live.call.micOff') : t('live.call.micOn')}
          className={cx('grid size-8 place-items-center rounded-lg', isMicrophoneEnabled ? 'text-ink hover:bg-surface-3' : 'bg-[#e5484d]/20 text-negative')}
        >
          {isMicrophoneEnabled ? <Mic size={16} /> : <MicOff size={16} />}
        </button>
        <button onClick={onLeave} aria-label={t('live.space.leaveVoice')} className="grid size-8 place-items-center rounded-lg text-negative hover:bg-surface-3"><PhoneOff size={16} /></button>
      </div>
    </div>
  );
}
