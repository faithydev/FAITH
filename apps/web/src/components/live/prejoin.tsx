'use client';

import { buttonClass, cx } from '@/components/ui/primitives';
import { createLocalAudioTrack, createLocalVideoTrack, VideoPresets, type LocalAudioTrack, type LocalVideoTrack } from 'livekit-client';
import { Loader2, Mic, MicOff, Video, VideoOff } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Avatar, DEVICE_MESSAGE, deviceProblem, type AvChoices, type DeviceProblem } from './call';

const STORE = 'faith-av';

function saved(): Partial<AvChoices> {
  try {
    return JSON.parse(localStorage.getItem(STORE) ?? '{}') as Partial<AvChoices>;
  } catch {
    return {};
  }
}

function useDevices(kind: MediaDeviceKind, ready: boolean) {
  const [list, setList] = useState<MediaDeviceInfo[]>([]);
  useEffect(() => {
    if (!navigator.mediaDevices?.enumerateDevices) return;
    const load = () => navigator.mediaDevices.enumerateDevices().then((d) => setList(d.filter((x) => x.kind === kind && x.deviceId))).catch(() => {});
    load();
    navigator.mediaDevices.addEventListener('devicechange', load);
    return () => navigator.mediaDevices.removeEventListener('devicechange', load);
  }, [kind, ready]);
  return list;
}

/** A live bar for the microphone, so people see they will be heard before they join. */
function useLevel(track: LocalAudioTrack | null) {
  const [level, setLevel] = useState(0);
  useEffect(() => {
    if (!track) return setLevel(0);
    const ctx = new AudioContext();
    const src = ctx.createMediaStreamSource(new MediaStream([track.mediaStreamTrack]));
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 256;
    src.connect(analyser);
    const data = new Uint8Array(analyser.frequencyBinCount);
    let raf = 0;
    const tick = () => {
      analyser.getByteFrequencyData(data);
      setLevel(Math.min(1, data.reduce((a, b) => a + b, 0) / data.length / 70));
      raf = requestAnimationFrame(tick);
    };
    tick();
    return () => { cancelAnimationFrame(raf); void ctx.close(); };
  }, [track]);
  return level;
}

/**
 * The step before a call, as in Google Meet: a camera preview, a microphone meter, device choice
 * and, for guests, a name. Choices are remembered on this device.
 */
export function PreJoin({ title, subtitle, askName, joinLabel, busy, onJoin, notice }: {
  title: string; subtitle?: ReactNode; askName: boolean; joinLabel: string; busy?: boolean; notice?: ReactNode;
  onJoin: (c: AvChoices & { name: string }) => void;
}) {
  const t = useTranslations();
  const initial = useRef(saved());
  const [video, setVideo] = useState(initial.current.video ?? true);
  const [audio, setAudio] = useState(initial.current.audio ?? true);
  const [videoDeviceId, setVideoDeviceId] = useState(initial.current.videoDeviceId);
  const [audioDeviceId, setAudioDeviceId] = useState(initial.current.audioDeviceId);
  const [name, setName] = useState('');
  const [camTrack, setCamTrack] = useState<LocalVideoTrack | null>(null);
  const [micTrack, setMicTrack] = useState<LocalAudioTrack | null>(null);
  const [problem, setProblem] = useState<DeviceProblem | null>(null);
  const el = useRef<HTMLVideoElement>(null);
  const cams = useDevices('videoinput', !!camTrack);
  const mics = useDevices('audioinput', !!micTrack);
  const level = useLevel(micTrack);

  useEffect(() => {
    if (!video) return setCamTrack(null);
    let made: LocalVideoTrack | undefined;
    let gone = false;
    createLocalVideoTrack({ deviceId: videoDeviceId, resolution: VideoPresets.h720.resolution })
      .then((tr) => { if (gone) tr.stop(); else { made = tr; setCamTrack(tr); setProblem(null); } })
      .catch((err: unknown) => {
        if (gone) return;
        const p = deviceProblem(err);
        // A camera remembered from another day may be gone: fall back to the default one.
        if (p === 'missing' && videoDeviceId) return setVideoDeviceId(undefined);
        setProblem(p);
        setVideo(false);
      });
    return () => { gone = true; made?.stop(); };
  }, [video, videoDeviceId]);

  useEffect(() => {
    if (!audio) return setMicTrack(null);
    let made: LocalAudioTrack | undefined;
    let gone = false;
    createLocalAudioTrack({ deviceId: audioDeviceId, echoCancellation: true, noiseSuppression: true })
      .then((tr) => { if (gone) tr.stop(); else { made = tr; setMicTrack(tr); } })
      .catch((err: unknown) => {
        if (gone) return;
        const p = deviceProblem(err);
        if (p === 'missing' && audioDeviceId) return setAudioDeviceId(undefined);
        setProblem(p);
        setAudio(false);
      });
    return () => { gone = true; made?.stop(); };
  }, [audio, audioDeviceId]);

  useEffect(() => {
    const v = el.current;
    if (!camTrack || !v) return;
    camTrack.attach(v);
    return () => { camTrack.detach(v); };
  }, [camTrack]);

  const join = () => {
    const choices: AvChoices = { audio, video, audioDeviceId, videoDeviceId };
    try { localStorage.setItem(STORE, JSON.stringify(choices)); } catch {}
    onJoin({ ...choices, name: name.trim() });
  };

  return (
    <div className="mx-auto grid min-h-svh max-w-5xl items-center gap-8 px-4 py-10 lg:grid-cols-[1.4fr_1fr]">
      <div>
        <div className="relative aspect-video overflow-hidden rounded-3xl border border-line bg-[#0b0b0b] shadow-3">
          {camTrack ? (
            <video ref={el} muted playsInline className="size-full object-cover" style={{ transform: 'scaleX(-1)' }} />
          ) : (
            <div className="grid size-full place-items-center text-sm text-muted">
              <div className="flex flex-col items-center gap-3"><Avatar name={name || '?'} size="lg" /><span>{t('live.call.noCamera')}</span></div>
            </div>
          )}
          <div className="absolute inset-x-0 bottom-4 flex justify-center gap-3">
            <button
              onClick={() => setAudio((a) => !a)} aria-pressed={audio} aria-label={audio ? t('live.call.micOff') : t('live.call.micOn')}
              className={cx('relative grid size-12 place-items-center overflow-hidden rounded-full border text-white', audio ? 'border-white/20 bg-black/50' : 'border-transparent bg-[#e5484d]')}
            >
              {audio && <span aria-hidden className="absolute inset-x-0 bottom-0 bg-neon/35 transition-[height] duration-75" style={{ height: `${level * 100}%` }} />}
              <span className="relative">{audio ? <Mic size={20} /> : <MicOff size={20} />}</span>
            </button>
            <button
              onClick={() => setVideo((v) => !v)} aria-pressed={video} aria-label={video ? t('live.call.camOff') : t('live.call.camOn')}
              className={cx('grid size-12 place-items-center rounded-full border text-white', video ? 'border-white/20 bg-black/50' : 'border-transparent bg-[#e5484d]')}
            >
              {video ? <Video size={20} /> : <VideoOff size={20} />}
            </button>
          </div>
        </div>
        <div className="mt-3 grid gap-2 sm:grid-cols-2">
          <select aria-label={t('live.call.mic')} className="fx-input" value={audioDeviceId ?? ''} onChange={(e) => setAudioDeviceId(e.target.value || undefined)}>
            <option value="">{t('live.call.mic')}</option>
            {mics.map((d) => <option key={d.deviceId} value={d.deviceId}>{d.label || d.deviceId.slice(0, 8)}</option>)}
          </select>
          <select aria-label={t('live.call.camera')} className="fx-input" value={videoDeviceId ?? ''} onChange={(e) => setVideoDeviceId(e.target.value || undefined)}>
            <option value="">{t('live.call.camera')}</option>
            {cams.map((d) => <option key={d.deviceId} value={d.deviceId}>{d.label || d.deviceId.slice(0, 8)}</option>)}
          </select>
        </div>
        {problem && <p role="alert" className="mt-3 text-sm text-warning">{t(DEVICE_MESSAGE[problem])}</p>}
      </div>
      <div className="text-center lg:text-start">
        <h1 className="font-display text-3xl font-semibold tracking-tight">{title}</h1>
        {subtitle && <div className="mt-2 text-muted">{subtitle}</div>}
        {notice}
        <form onSubmit={(e) => { e.preventDefault(); join(); }} className="mt-6 space-y-3">
          {askName && (
            <label className="block text-start">
              <span className="mb-1.5 block text-[0.8125rem] font-medium text-muted">{t('live.prejoin.name')}</span>
              <input required maxLength={40} autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder={t('live.prejoin.namePlaceholder')} className="fx-input" />
            </label>
          )}
          <button type="submit" disabled={busy || (askName && !name.trim())} className={buttonClass('primary', 'lg', 'w-full sm:w-auto')}>
            {busy && <Loader2 size={16} className="animate-spin" />}{joinLabel}
          </button>
        </form>
      </div>
    </div>
  );
}
