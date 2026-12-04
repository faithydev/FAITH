'use client';

import { toast, useErrorMessage } from '@/components/ui/client';
import { Button, fieldClass } from '@/components/ui/primitives';
import { AlertTriangle, Loader2, Rocket } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useId, useState } from 'react';
import { clientApi } from '@/lib/client';

const PHRASE = 'FAITH LAUNCH';

type Preview = { counts: Record<string, number>; remembered: { email: string; roles: string[] }[] };
type Done = { backup: string; removed: Record<string, number>; remembered: { email: string; roles: string[] }[] };

/**
 * The launch reset, for a founder only: every account and everything made with them goes, after
 * an encrypted backup. The team's roles are kept against their email addresses, so signing in
 * again with the same Google address brings them back. Nothing happens until the founder types
 * the phrase and ticks the box themselves.
 */
export function LaunchReset({ preview }: { preview: Preview }) {
  const t = useTranslations();
  const id = useId();
  const errorMessage = useErrorMessage();
  const [phrase, setPhrase] = useState('');
  const [sure, setSure] = useState(false);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<Done | null>(null);

  async function run() {
    setBusy(true);
    try {
      setDone(await clientApi<Done>('/admin/staff/launch-reset', { body: { phrase: phrase.trim(), confirm: true } }));
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  if (done) {
    return (
      <div role="status" className="rounded-2xl border border-positive/40 p-5" data-testid="launch-done">
        <p className="flex items-center gap-2 font-semibold text-positive"><Rocket size={18} />{t('admin.staff.resetDone')}</p>
        <p className="mt-2 text-sm text-muted">{t('admin.staff.resetDoneBody', { backup: done.backup })}</p>
        <ul className="mt-3 space-y-1 text-sm">
          {done.remembered.map((r) => <li key={r.email}><span className="font-mono">{r.email}</span> · {r.roles.join(', ')}</li>)}
        </ul>
        <a href="/login" className="fx-btn fx-primary fx-md mt-4 inline-flex">{t('admin.staff.resetSignIn')}</a>
      </div>
    );
  }

  const ready = phrase.trim() === PHRASE && sure;
  return (
    <div className="rounded-2xl border border-negative/40 p-5">
      <p className="flex items-center gap-2 font-semibold text-negative"><AlertTriangle size={18} />{t('admin.staff.resetTitle')}</p>
      <p className="mt-2 text-sm text-muted">{t('admin.staff.resetBody')}</p>
      <dl className="mt-4 grid grid-cols-2 gap-2 text-sm sm:grid-cols-3">
        {Object.entries(preview.counts).map(([k, n]) => (
          <div key={k} className="rounded-xl border border-line px-3 py-2">
            <dt className="text-xs text-muted">{t(`admin.staff.counts.${k}`)}</dt>
            <dd className="text-lg font-semibold tabular-nums">{n}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-4 text-sm font-medium">{t('admin.staff.resetKept')}</p>
      {preview.remembered.length === 0 ? <p className="mt-1 text-sm text-muted">{t('admin.staff.resetKeptNone')}</p> : (
        <ul className="mt-1 space-y-1 text-sm">
          {preview.remembered.map((r) => <li key={r.email}><span className="font-mono">{r.email}</span> · {r.roles.join(', ')}</li>)}
        </ul>
      )}
      <div className="mt-5 max-w-sm">
        <label htmlFor={`${id}-phrase`} className={fieldClass.label}>{t('admin.staff.resetType', { phrase: PHRASE })}</label>
        <input id={`${id}-phrase`} value={phrase} onChange={(e) => setPhrase(e.target.value)} autoComplete="off" spellCheck={false} className={fieldClass.input} data-testid="launch-phrase" />
      </div>
      <label className="mt-3 flex items-start gap-2.5 text-sm">
        <input type="checkbox" checked={sure} onChange={(e) => setSure(e.target.checked)} className="mt-0.5 size-4 accent-[var(--accent)]" />
        <span>{t('admin.staff.resetConfirm')}</span>
      </label>
      <Button variant="primary" className="mt-4" onClick={run} disabled={!ready || busy} data-testid="launch-run">
        {busy && <Loader2 size={15} className="animate-spin" />}{t('admin.staff.resetRun')}
      </Button>
      <p className="mt-2 text-xs text-subtle">{t('admin.staff.resetFresh')}</p>
    </div>
  );
}
