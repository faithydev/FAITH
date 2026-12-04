'use client';

import { toast, useErrorMessage } from '@/components/ui/client';
import { Button, fieldClass } from '@/components/ui/primitives';
import { useRouter } from '@/i18n/navigation';
import { clientApi } from '@/lib/client';
import { KeyRound, Loader2 } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useId, useState, type FormEvent } from 'react';

/**
 * A login a university made for its student starts with a temporary password the university saw.
 * Until the student sets their own, nothing else opens: the temporary one must not stay usable.
 */
export function MustChangePassword({ username }: { username: string }) {
  const t = useTranslations();
  const id = useId();
  const router = useRouter();
  const errorMessage = useErrorMessage();
  const [busy, setBusy] = useState(false);
  const [mismatch, setMismatch] = useState(false);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const next = String(f.get('next') ?? '');
    if (next !== String(f.get('repeat') ?? '')) return setMismatch(true);
    setMismatch(false);
    setBusy(true);
    try {
      await clientApi('/auth/change-password', { body: { current: String(f.get('current') ?? ''), next } });
      toast.success(t('auth.mustChange.done'));
      router.refresh();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-[100] grid place-items-center bg-black/75 p-3 backdrop-blur-sm">
      <form
        role="dialog" aria-modal="true" aria-labelledby={`${id}-title`} onSubmit={submit} data-testid="must-change"
        className="animate-rise w-full max-w-md space-y-4 rounded-[22px] border border-line-strong bg-surface p-6 shadow-3"
      >
        <span className="grid size-10 place-items-center rounded-full bg-accent-soft text-accent"><KeyRound size={18} /></span>
        <div>
          <h2 id={`${id}-title`} className="font-display text-lg font-semibold">{t('auth.mustChange.title')}</h2>
          <p className="mt-1 text-sm text-muted">{t('auth.mustChange.body', { username })}</p>
        </div>
        <input type="text" name="username" value={username} autoComplete="username" readOnly hidden />
        <div>
          <label htmlFor={`${id}-current`} className={fieldClass.label}>{t('auth.mustChange.current')}</label>
          <input id={`${id}-current`} name="current" type="password" autoComplete="current-password" required className={fieldClass.input} />
        </div>
        <div>
          <label htmlFor={`${id}-next`} className={fieldClass.label}>{t('auth.mustChange.next')}</label>
          <input id={`${id}-next`} name="next" type="password" autoComplete="new-password" minLength={10} maxLength={128} required aria-describedby={`${id}-hint`} className={fieldClass.input} />
          <p id={`${id}-hint`} className="mt-1 text-xs text-muted">{t('auth.mustChange.hint')}</p>
        </div>
        <div>
          <label htmlFor={`${id}-repeat`} className={fieldClass.label}>{t('auth.mustChange.repeat')}</label>
          <input id={`${id}-repeat`} name="repeat" type="password" autoComplete="new-password" minLength={10} maxLength={128} required aria-invalid={mismatch} className={fieldClass.input} />
          {mismatch && <p className="mt-1 text-xs text-negative">{t('auth.mustChange.mismatch')}</p>}
        </div>
        <Button type="submit" size="lg" className="w-full" disabled={busy}>{busy && <Loader2 size={15} className="animate-spin" />}{t('auth.mustChange.save')}</Button>
      </form>
    </div>
  );
}
