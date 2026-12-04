'use client';

import { toast, useErrorMessage } from '@/components/ui/client';
import { Button, cx, fieldClass } from '@/components/ui/primitives';
import { useRouter } from '@/i18n/navigation';
import { clientApi, uploadFile } from '@/lib/client';
import { CheckCircle2, FileUp, ImagePlus, Loader2, Plus, Trash2 } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useId, useState, type FormEvent } from 'react';

export const FIELD_TYPES = ['text', 'textarea', 'email', 'phone', 'url', 'select', 'checkbox', 'number', 'date'] as const;
export type FormField = { key: string; label: string; type: (typeof FIELD_TYPES)[number]; required: boolean; options?: string[] };
export type OrgPost = {
  id?: string; kind: 'NEWS' | 'EVENT' | 'COMPETITION'; title: string; body: string; coverKey: string | null; status: string; membersOnly: boolean;
  startsAt: string | null; endsAt: string | null; location: string | null; onlineUrl: string | null; acceptEntries: boolean;
  formFields: FormField[]; capacity: number | null; applyBy: string | null;
};

/** `2026-12-10T09:00` in the browser's own time zone, for a datetime-local input. */
function localInput(iso: string | null) {
  if (!iso) return '';
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
const toIso = (v: FormDataEntryValue | null) => (v ? new Date(String(v)).toISOString() : null);

/** Field keys are ASCII and unique: made from the label when the organizer leaves them alone. */
function keyFrom(label: string, taken: Set<string>) {
  const base = label.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 30) || 'field';
  let key = base;
  for (let i = 2; taken.has(key); i++) key = `${base}_${i}`;
  return key;
}

/**
 * News, an event or a competition, with its own application form when it takes entries. The
 * organization writes the questions; applicants answer them on the public page.
 */
export function PostEditor({ orgId, post }: { orgId: string; post?: OrgPost }) {
  const t = useTranslations();
  const id = useId();
  const router = useRouter();
  const errorMessage = useErrorMessage();
  const [kind, setKind] = useState<OrgPost['kind']>(post?.kind ?? 'NEWS');
  const [entries, setEntries] = useState(post?.acceptEntries ?? false);
  const [fields, setFields] = useState<(FormField & { optionsText: string })[]>(() => (post?.formFields ?? []).map((f) => ({ ...f, optionsText: (f.options ?? []).join(', ') })));
  const [cover, setCover] = useState<string | null>(post?.coverKey ?? null);
  const [uploading, setUploading] = useState(false);
  const [busy, setBusy] = useState(false);

  async function pickCover(file: File | undefined) {
    if (!file) return;
    setUploading(true);
    try {
      setCover((await uploadFile(file, 'image')).storageKey);
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setUploading(false);
    }
  }

  const update = (i: number, patch: Partial<FormField & { optionsText: string }>) => setFields((fs) => fs.map((f, j) => (j === i ? { ...f, ...patch } : f)));

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const taken = new Set<string>();
    const formFields = entries && kind !== 'NEWS' ? fields.filter((x) => x.label.trim()).map((x) => {
      const key = x.key && !taken.has(x.key) ? x.key : keyFrom(x.label, taken);
      taken.add(key);
      const options = x.type === 'select' ? x.optionsText.split(',').map((o) => o.trim()).filter(Boolean).slice(0, 30) : undefined;
      return { key, label: x.label.trim(), type: x.type, required: x.required, options };
    }) : [];
    const body = {
      kind, title: String(f.get('title') ?? '').trim(), body: String(f.get('body') ?? '').trim(), coverKey: cover,
      status: String(f.get('status') ?? 'PUBLISHED'), membersOnly: f.get('membersOnly') === 'on',
      startsAt: kind === 'NEWS' ? null : toIso(f.get('startsAt')), endsAt: kind === 'NEWS' ? null : toIso(f.get('endsAt')),
      location: kind === 'NEWS' ? null : String(f.get('location') ?? '').trim() || null,
      onlineUrl: kind === 'NEWS' ? null : String(f.get('onlineUrl') ?? '').trim() || null,
      acceptEntries: kind !== 'NEWS' && entries, formFields,
      capacity: kind !== 'NEWS' && entries && f.get('capacity') ? Number(f.get('capacity')) : null,
      applyBy: kind !== 'NEWS' && entries ? toIso(f.get('applyBy')) : null,
    };
    setBusy(true);
    try {
      const saved = await clientApi<{ id: string }>(post?.id ? `/org-posts/${post.id}` : `/orgs/${orgId}/posts`, { method: post?.id ? 'PUT' : 'POST', body });
      toast.success(t('campus.posts.saved'));
      router.push(`/app/campus/posts/${saved.id}`);
      router.refresh();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  const input = (name: string, label: string, props: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <div>
      <label htmlFor={`${id}-${name}`} className={fieldClass.label}>{label}</label>
      <input id={`${id}-${name}`} name={name} className={fieldClass.input} {...props} />
    </div>
  );

  return (
    <form onSubmit={submit} className="space-y-6">
      <fieldset>
        <legend className={fieldClass.label}>{t('campus.posts.kind')}</legend>
        <div className="flex flex-wrap gap-2">
          {(['NEWS', 'EVENT', 'COMPETITION'] as const).map((k) => (
            <button
              key={k} type="button" onClick={() => setKind(k)} aria-pressed={kind === k}
              className={cx('rounded-xl border px-3.5 py-2 text-sm transition-colors', kind === k ? 'border-accent bg-accent-soft text-ink' : 'border-line text-muted hover:border-line-strong')}
            >{t(`campus.posts.kinds.${k}`)}</button>
          ))}
        </div>
      </fieldset>

      <div className="grid gap-4">
        {input('title', t('campus.posts.title'), { required: true, maxLength: 120, defaultValue: post?.title })}
        <div>
          <label htmlFor={`${id}-body`} className={fieldClass.label}>{t('campus.posts.body')}</label>
          <textarea id={`${id}-body`} name="body" rows={8} required maxLength={20000} defaultValue={post?.body} className={fieldClass.input} />
        </div>
        <div>
          <p className={fieldClass.label}>{t('campus.posts.cover')}</p>
          <div className="flex items-center gap-3">
            {cover
              ? <span className="relative block h-16 w-28 overflow-hidden rounded-lg border border-line bg-surface-2"><img src={`/api/v1/files/${cover}`} alt="" className="h-full w-full object-cover" /></span>
              : <span className="grid h-16 w-28 place-items-center rounded-lg border border-dashed border-line-strong text-subtle"><ImagePlus size={18} /></span>}
            <label htmlFor={`${id}-cover`} className="fx-btn fx-secondary fx-sm cursor-pointer">{uploading ? <Loader2 size={14} className="animate-spin" /> : null}{t('campus.posts.coverPick')}</label>
            <input id={`${id}-cover`} type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" onChange={(e) => { void pickCover(e.target.files?.[0]); e.target.value = ''; }} />
            {cover && <Button size="sm" variant="ghost" onClick={() => setCover(null)} aria-label={t('campus.posts.coverRemove')}><Trash2 size={14} /></Button>}
          </div>
        </div>
      </div>

      {kind !== 'NEWS' && (
        <div className="grid gap-4 sm:grid-cols-2">
          {input('startsAt', t('campus.posts.startsAt'), { type: 'datetime-local', defaultValue: localInput(post?.startsAt ?? null) })}
          {input('endsAt', t('campus.posts.endsAt'), { type: 'datetime-local', defaultValue: localInput(post?.endsAt ?? null) })}
          {input('location', t('campus.posts.location'), { maxLength: 200, defaultValue: post?.location ?? '' })}
          {input('onlineUrl', t('campus.posts.onlineUrl'), { type: 'url', placeholder: 'https://', defaultValue: post?.onlineUrl ?? '' })}
        </div>
      )}

      {kind !== 'NEWS' && (
        <section className="rounded-2xl border border-line p-4">
          <label className="flex items-start gap-2.5 text-sm">
            <input type="checkbox" checked={entries} onChange={(e) => setEntries(e.target.checked)} className="mt-0.5 size-4 accent-[var(--accent)]" />
            <span><span className="font-medium">{kind === 'COMPETITION' ? t('campus.posts.acceptEntriesCompetition') : t('campus.posts.acceptEntries')}</span><span className="block text-xs text-muted">{t('campus.posts.acceptEntriesHint')}</span></span>
          </label>
          {entries && (
            <div className="mt-4 space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                {input('capacity', t('campus.posts.capacity'), { type: 'number', min: 1, max: 100000, defaultValue: post?.capacity ?? '' })}
                {input('applyBy', t('campus.posts.applyBy'), { type: 'datetime-local', defaultValue: localInput(post?.applyBy ?? null) })}
              </div>
              <div>
                <p className="text-sm font-medium">{t('campus.posts.formTitle')}</p>
                <p className="text-xs text-muted">{t('campus.posts.formHint')}</p>
                <ul className="mt-3 space-y-2.5">
                  {fields.map((f, i) => (
                    <li key={i} className="grid gap-2 rounded-xl border border-line p-3 sm:grid-cols-[1fr_9rem_auto_auto] sm:items-center">
                      <input aria-label={t('campus.posts.fieldLabel')} placeholder={t('campus.posts.fieldLabel')} value={f.label} maxLength={160} onChange={(e) => update(i, { label: e.target.value })} className={fieldClass.input} />
                      <select aria-label={t('campus.posts.fieldType')} value={f.type} onChange={(e) => update(i, { type: e.target.value as FormField['type'] })} className={fieldClass.input}>
                        {FIELD_TYPES.map((x) => <option key={x} value={x}>{t(`campus.posts.fieldTypes.${x}`)}</option>)}
                      </select>
                      <label className="flex items-center gap-1.5 text-xs"><input type="checkbox" checked={f.required} onChange={(e) => update(i, { required: e.target.checked })} className="size-4 accent-[var(--accent)]" />{t('campus.posts.fieldRequired')}</label>
                      <Button size="sm" variant="ghost" aria-label={t('campus.posts.fieldRemove')} onClick={() => setFields((fs) => fs.filter((_, j) => j !== i))}><Trash2 size={14} /></Button>
                      {f.type === 'select' && (
                        <input aria-label={t('campus.posts.fieldOptions')} placeholder={t('campus.posts.fieldOptions')} value={f.optionsText} onChange={(e) => update(i, { optionsText: e.target.value })} className={cx(fieldClass.input, 'sm:col-span-4')} />
                      )}
                    </li>
                  ))}
                </ul>
                {fields.length < 25 && (
                  <Button size="sm" variant="secondary" className="mt-2.5" onClick={() => setFields((fs) => [...fs, { key: '', label: '', type: 'text', required: true, optionsText: '' }])}>
                    <Plus size={14} />{t('campus.posts.fieldAdd')}
                  </Button>
                )}
              </div>
            </div>
          )}
        </section>
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor={`${id}-status`} className={fieldClass.label}>{t('campus.posts.status')}</label>
          <select id={`${id}-status`} name="status" defaultValue={post?.status ?? 'PUBLISHED'} className={fieldClass.input}>
            {(['PUBLISHED', 'DRAFT', 'ARCHIVED'] as const).map((s) => <option key={s} value={s}>{t(`campus.posts.statuses.${s}`)}</option>)}
          </select>
        </div>
        <label className="flex items-center gap-2.5 self-end pb-2 text-sm">
          <input type="checkbox" name="membersOnly" defaultChecked={post?.membersOnly} className="size-4 accent-[var(--accent)]" />{t('campus.posts.membersOnly')}
        </label>
      </div>
      <Button type="submit" size="lg" disabled={busy || uploading} data-testid="post-save">{busy && <Loader2 size={15} className="animate-spin" />}{t('campus.posts.save')}</Button>
    </form>
  );
}

type Entry = { id: string; status: string; answers: Record<string, string | number | boolean>; submissionUrl: string | null; createdAt: string } | null;

/** The applicant's side: the organization's questions, an optional file or link, and withdrawing. */
export function ApplyForm({ slug, kind, fields, mine, open, full, signedIn, loginHref }: {
  slug: string; kind: string; fields: FormField[]; mine: Entry; open: boolean; full: boolean; signedIn: boolean; loginHref: string;
}) {
  const t = useTranslations();
  const id = useId();
  const router = useRouter();
  const errorMessage = useErrorMessage();
  const [busy, setBusy] = useState(false);
  const [file, setFile] = useState<{ id: string; name: string } | null>(null);
  const [uploading, setUploading] = useState(false);
  const active = mine && ['SUBMITTED', 'WAITLISTED', 'ACCEPTED'].includes(mine.status);

  if (!signedIn) return <a href={loginHref} className="fx-btn fx-primary fx-md">{t('campus.apply.signIn')}</a>;
  if (mine?.status === 'ACCEPTED') return <p className="flex items-center gap-2 font-medium text-positive"><CheckCircle2 size={18} />{t('campus.apply.accepted')}</p>;
  if (!open && !active) return <p className="text-sm text-muted">{t('campus.apply.closed')}</p>;

  async function pick(f: File | undefined) {
    if (!f) return;
    setUploading(true);
    try {
      const up = await uploadFile(f, 'entry');
      setFile({ id: up.id, name: f.name });
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setUploading(false);
    }
  }

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const answers: Record<string, string | boolean | number> = {};
    for (const x of fields) {
      if (x.type === 'checkbox') answers[x.key] = f.get(x.key) === 'on';
      else {
        const v = String(f.get(x.key) ?? '').trim();
        if (v) answers[x.key] = x.type === 'number' ? Number(v) : v;
      }
    }
    setBusy(true);
    try {
      const r = await clientApi<{ status: string }>(`/news/${slug}/entries`, { body: { answers, submissionUrl: String(f.get('submissionUrl') ?? '').trim() || null, uploadId: file?.id } });
      toast.success(r.status === 'WAITLISTED' ? t('campus.apply.waitlisted') : t('campus.apply.sent'));
      router.refresh();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function withdraw() {
    if (!window.confirm(t('campus.apply.withdrawConfirm'))) return;
    try {
      await clientApi(`/news/${slug}/entries/mine`, { method: 'DELETE' });
      router.refresh();
    } catch (err) {
      toast.error(errorMessage(err));
    }
  }

  return (
    <form onSubmit={submit} className="space-y-4" data-testid="apply-form">
      {active && <p className="rounded-xl border border-line bg-surface-2 p-3 text-sm">{mine.status === 'WAITLISTED' ? t('campus.apply.youWaitlisted') : t('campus.apply.youApplied')}</p>}
      {full && !active && <p className="text-sm text-warning">{t('campus.apply.fullNote')}</p>}
      {fields.map((x) => {
        const name = x.key;
        const value = mine?.answers?.[name];
        const label = <label htmlFor={`${id}-${name}`} className={fieldClass.label}>{x.label}{x.required && ' *'}</label>;
        if (x.type === 'checkbox') {
          return (
            <label key={name} className="flex items-start gap-2.5 text-sm">
              <input id={`${id}-${name}`} type="checkbox" name={name} required={x.required} defaultChecked={value === true} className="mt-0.5 size-4 accent-[var(--accent)]" />{x.label}
            </label>
          );
        }
        return (
          <div key={name}>
            {label}
            {x.type === 'textarea' ? <textarea id={`${id}-${name}`} name={name} rows={4} required={x.required} maxLength={4000} defaultValue={value === undefined ? '' : String(value)} className={fieldClass.input} />
              : x.type === 'select' ? (
                <select id={`${id}-${name}`} name={name} required={x.required} defaultValue={value === undefined ? '' : String(value)} className={fieldClass.input}>
                  <option value="">—</option>
                  {(x.options ?? []).map((o) => <option key={o} value={o}>{o}</option>)}
                </select>
              ) : (
                <input
                  id={`${id}-${name}`} name={name} required={x.required} maxLength={4000} defaultValue={value === undefined ? '' : String(value)} className={fieldClass.input}
                  type={x.type === 'phone' ? 'tel' : x.type}
                />
              )}
          </div>
        );
      })}
      {kind === 'COMPETITION' && (
        <div>
          <label htmlFor={`${id}-url`} className={fieldClass.label}>{t('campus.apply.workLink')}</label>
          <input id={`${id}-url`} name="submissionUrl" type="url" placeholder="https://" defaultValue={mine?.submissionUrl ?? ''} className={fieldClass.input} />
        </div>
      )}
      <div>
        <p className={fieldClass.label}>{t('campus.apply.file')}</p>
        <label htmlFor={`${id}-file`} className="flex cursor-pointer items-center gap-2 rounded-xl border border-dashed border-line-strong p-3 text-sm text-muted hover:border-accent hover:text-ink">
          {uploading ? <Loader2 size={16} className="animate-spin" /> : <FileUp size={16} />}<span className="truncate">{file?.name ?? t('campus.apply.filePick')}</span>
        </label>
        <input id={`${id}-file`} type="file" className="sr-only" accept="image/png,image/jpeg,image/webp,application/pdf,application/zip,.zip,.pdf,.png,.jpg,.jpeg,.webp,.docx,.pptx,.xlsx" onChange={(e) => { void pick(e.target.files?.[0]); e.target.value = ''; }} />
      </div>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={busy || uploading} data-testid="apply-send">{busy && <Loader2 size={15} className="animate-spin" />}{active ? t('campus.apply.update') : t('campus.apply.send')}</Button>
        {active && <Button variant="ghost" onClick={withdraw}>{t('campus.apply.withdraw')}</Button>}
      </div>
    </form>
  );
}
