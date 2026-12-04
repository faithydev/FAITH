'use client';

import { toast, useErrorMessage } from '@/components/ui/client';
import { Badge, Button, fieldClass } from '@/components/ui/primitives';
import { AlertTriangle, Loader2, Rocket } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useId, useState } from 'react';
import { clientApi } from '@/lib/client';

const PHRASE = 'FAITH LAUNCH';
/** The most super admins the launch reset names; the API holds the same limit. */
const MAX_SUPER_ADMINS = 5;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

type Member = { email: string; roles: string[] };
type Preview = { counts: Record<string, number>; staff: Member[]; founderEmail: string };
type Done = { backup: string; removed: Record<string, number>; team: Member[] };

/** Addresses typed one per line; commas, semicolons and spaces separate them too. */
const addresses = (text: string) => text.split(/[\s,;]+/).map((e) => e.trim().toLowerCase()).filter(Boolean);

/**
 * The launch reset, for the founder only: every account and everything made with them goes, after
 * an encrypted backup. Only the team named here gets staff rights back: the founder (CEO) and up
 * to five super admins, each when they sign in with that address proven through Google. Nothing
 * happens until the founder types the phrase and ticks the box themselves.
 */
export function LaunchReset({ preview }: { preview: Preview }) {
  const t = useTranslations();
  const id = useId();
  const errorMessage = useErrorMessage();
  const [founderEmail, setFounderEmail] = useState(preview.founderEmail);
  const [admins, setAdmins] = useState('');
  const [phrase, setPhrase] = useState('');
  const [sure, setSure] = useState(false);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<Done | null>(null);

  const founder = founderEmail.trim().toLowerCase();
  const founderOk = EMAIL.test(founder);
  const superAdmins = addresses(admins);
  // A malformed address, one typed twice, or the founder's own listed again is named back.
  const seen = new Set([founder]);
  const bad: string[] = [];
  for (const e of superAdmins) {
    if (!EMAIL.test(e) || seen.has(e)) bad.push(e);
    seen.add(e);
  }
  const tooMany = superAdmins.length > MAX_SUPER_ADMINS;
  const team: Member[] = [
    ...(founderOk ? [{ email: founder, roles: ['founder', 'super_admin'] }] : []),
    ...superAdmins.filter((e) => !bad.includes(e)).map((email) => ({ email, roles: ['super_admin'] })),
  ];
  const ready = phrase.trim() === PHRASE && sure && founderOk && bad.length === 0 && !tooMany;

  async function run() {
    setBusy(true);
    try {
      setDone(await clientApi<Done>('/admin/staff/launch-reset', { body: { phrase: phrase.trim(), confirm: true, founderEmail: founder, superAdmins } }));
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  const members = (list: Member[], testId: string) => (
    <ul className="mt-2 divide-y divide-line rounded-xl border border-line text-sm" data-testid={testId}>
      {list.map((m) => (
        <li key={m.email} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
          <span className="break-all font-mono">{m.email}</span>
          <span className="flex flex-wrap gap-1">
            {m.roles.map((r) => <Badge key={r} tone={r === 'founder' ? 'accent' : 'neutral'}>{t(`app.roles.${r}`)}</Badge>)}
          </span>
        </li>
      ))}
    </ul>
  );

  if (done) {
    return (
      <div role="status" className="rounded-2xl border border-positive/40 p-5" data-testid="launch-done">
        <p className="flex items-center gap-2 font-semibold text-positive"><Rocket size={18} />{t('admin.staff.resetDone')}</p>
        <p className="mt-2 text-sm text-muted">{t('admin.staff.resetDoneBody', { backup: done.backup })}</p>
        {members(done.team, 'launch-team-done')}
        <a href="/login" className="fx-btn fx-primary fx-md mt-4 inline-flex">{t('admin.staff.resetSignIn')}</a>
      </div>
    );
  }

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

      <p className="mt-5 text-sm font-medium">{t('admin.staff.resetKept')}</p>
      {preview.staff.length === 0 ? <p className="mt-1 text-sm text-muted">{t('admin.staff.resetKeptNone')}</p> : members(preview.staff, 'launch-staff-now')}

      <fieldset className="mt-6 rounded-xl border border-line p-4">
        <legend className="px-1 text-sm font-semibold">{t('admin.staff.rosterTitle')}</legend>
        <p className="text-sm text-muted">{t('admin.staff.rosterBody')}</p>
        <div className="mt-4 max-w-md">
          <label htmlFor={`${id}-founder`} className={fieldClass.label}>{t('admin.staff.founderEmail')}</label>
          <input
            id={`${id}-founder`} type="email" value={founderEmail} onChange={(e) => setFounderEmail(e.target.value)}
            autoComplete="off" spellCheck={false} required aria-invalid={!founderOk} aria-describedby={`${id}-founder-hint`}
            className={fieldClass.input} data-testid="launch-founder"
          />
          <p id={`${id}-founder-hint`} className="mt-1 text-xs text-subtle">{t('admin.staff.founderHint')}</p>
        </div>
        <div className="mt-4 max-w-md">
          <label htmlFor={`${id}-admins`} className={fieldClass.label}>{t('admin.staff.superAdmins')}</label>
          <textarea
            id={`${id}-admins`} rows={3} value={admins} onChange={(e) => setAdmins(e.target.value)} placeholder="name@gmail.com"
            spellCheck={false} aria-invalid={bad.length > 0 || tooMany} aria-describedby={`${id}-admins-hint`}
            className={fieldClass.input} data-testid="launch-super-admins"
          />
          <p id={`${id}-admins-hint`} className="mt-1 text-xs text-subtle">{t('admin.staff.superAdminsHint', { max: MAX_SUPER_ADMINS })}</p>
          {bad.length > 0 && <p role="alert" className="mt-1 text-xs text-negative">{t('admin.staff.teamBad', { emails: bad.join(', ') })}</p>}
          {tooMany && <p role="alert" className="mt-1 text-xs text-negative">{t('admin.staff.teamTooMany', { max: MAX_SUPER_ADMINS })}</p>}
        </div>
        {team.length > 0 && members(team, 'launch-team')}
      </fieldset>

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
