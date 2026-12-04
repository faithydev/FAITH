'use client';

import { toast, useErrorMessage } from '@/components/ui/client';
import { Button, cx, fieldClass } from '@/components/ui/primitives';
import { useRouter } from '@/i18n/navigation';
import { clientApi } from '@/lib/client';
import { CheckCircle2, Loader2, Plus, Trash2, XCircle } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useId, useState } from 'react';

type Question = { id: string; prompt: string; options: string[]; multiple: boolean };
type Result = { questionId: string; chosen: number[]; right: boolean; correct?: number[]; explanation?: string | null };
type Attempt = { id: string; score: number; total: number; passed: boolean; passPct: number; results: Result[]; progress: { courseCompleted: boolean } | null };

/** The test after a lesson: graded on the server; the answers come with a passing attempt. */
export function QuizRunner({ lessonId, questions, passPct, passedBefore, backHref }: { lessonId: string; questions: Question[]; passPct: number; passedBefore: boolean; backHref: string }) {
  const t = useTranslations();
  const router = useRouter();
  const errorMessage = useErrorMessage();
  const [answers, setAnswers] = useState<Record<string, number[]>>({});
  const [result, setResult] = useState<Attempt | null>(null);
  const [busy, setBusy] = useState(false);

  function choose(q: Question, i: number) {
    setAnswers((a) => {
      const cur = a[q.id] ?? [];
      if (!q.multiple) return { ...a, [q.id]: [i] };
      return { ...a, [q.id]: cur.includes(i) ? cur.filter((x) => x !== i) : [...cur, i] };
    });
  }

  async function submit() {
    setBusy(true);
    try {
      const r = await clientApi<Attempt>(`/lessons/${lessonId}/quiz/attempts`, { body: { answers } });
      setResult(r);
      window.scrollTo({ top: 0, behavior: 'smooth' });
      router.refresh();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  const byId = new Map(result?.results.map((r) => [r.questionId, r]));
  const answered = questions.filter((q) => (answers[q.id] ?? []).length > 0).length;

  return (
    <div className="space-y-5">
      {result && (
        <div role="status" className={cx('rounded-2xl border p-4', result.passed ? 'border-positive/40' : 'border-negative/40')} data-testid="quiz-result">
          <p className={cx('flex items-center gap-2 font-semibold', result.passed ? 'text-positive' : 'text-negative')}>
            {result.passed ? <CheckCircle2 size={18} /> : <XCircle size={18} />}
            {result.passed ? t('campus.quiz.passed') : t('campus.quiz.failed')} · {result.score}/{result.total}
          </p>
          <p className="mt-1 text-sm text-muted">{result.passed ? (result.progress?.courseCompleted ? t('campus.quiz.courseDone') : t('campus.quiz.passedBody')) : t('campus.quiz.failedBody', { pct: result.passPct })}</p>
          <div className="mt-3 flex gap-2">
            {!result.passed && <Button size="sm" onClick={() => { setResult(null); setAnswers({}); }}>{t('campus.quiz.retry')}</Button>}
            <a href={backHref} className="fx-btn fx-secondary fx-sm">{t('campus.quiz.back')}</a>
          </div>
        </div>
      )}
      {!result && passedBefore && <p className="text-sm text-positive">{t('campus.quiz.alreadyPassed')}</p>}
      <p className="text-sm text-muted">{t('campus.quiz.rules', { pct: passPct, count: questions.length })}</p>
      <ol className="space-y-4">
        {questions.map((q, n) => {
          const r = byId.get(q.id);
          return (
            <li key={q.id} className={cx('rounded-2xl border p-4', r ? (r.right ? 'border-positive/40' : 'border-negative/40') : 'border-line')}>
              <p className="font-medium"><span className="me-2 text-subtle tabular-nums">{n + 1}.</span>{q.prompt}</p>
              {q.multiple && <p className="mt-0.5 text-xs text-subtle">{t('campus.quiz.multiple')}</p>}
              <ul className="mt-3 space-y-2">
                {q.options.map((o, i) => {
                  const chosen = (answers[q.id] ?? []).includes(i);
                  const correct = r?.correct?.includes(i);
                  return (
                    <li key={i}>
                      <label className={cx('flex cursor-pointer items-start gap-2.5 rounded-xl border px-3 py-2 text-sm transition-colors', chosen ? 'border-accent bg-accent-soft' : 'border-line hover:border-line-strong', correct && 'border-positive')}>
                        <input
                          type={q.multiple ? 'checkbox' : 'radio'} name={q.id} checked={chosen} disabled={!!result}
                          onChange={() => choose(q, i)} className="mt-0.5 size-4 accent-[var(--accent)]"
                        />
                        <span>{o}</span>
                      </label>
                    </li>
                  );
                })}
              </ul>
              {r?.explanation && <p className="mt-2 text-sm text-muted">{r.explanation}</p>}
            </li>
          );
        })}
      </ol>
      {!result && (
        <Button size="lg" onClick={submit} disabled={busy || answered === 0} data-testid="quiz-submit">
          {busy && <Loader2 size={15} className="animate-spin" />}{t('campus.quiz.submit', { answered, total: questions.length })}
        </Button>
      )}
    </div>
  );
}

type Draft = { prompt: string; options: string[]; correct: number[]; explanation: string };

/** The teacher writes the test: questions, options, which are right, and an explanation. */
export function QuizEditor({ lessonId, initial, initialPass, backHref }: { lessonId: string; initial: Draft[]; initialPass: number; backHref: string }) {
  const t = useTranslations();
  const id = useId();
  const router = useRouter();
  const errorMessage = useErrorMessage();
  const [qs, setQs] = useState<Draft[]>(initial.length ? initial : [{ prompt: '', options: ['', ''], correct: [0], explanation: '' }]);
  const [pass, setPass] = useState(initialPass);
  const [busy, setBusy] = useState(false);

  const set = (i: number, patch: Partial<Draft>) => setQs((all) => all.map((q, j) => (j === i ? { ...q, ...patch } : q)));

  async function save() {
    const questions = qs
      .map((q) => {
        const keep = q.options.map((o, i) => ({ o: o.trim(), i })).filter((x) => x.o);
        const correct = keep.flatMap((x, n) => (q.correct.includes(x.i) ? [n] : []));
        return { prompt: q.prompt.trim(), options: keep.map((x) => x.o), correct, explanation: q.explanation.trim() || null };
      })
      .filter((q) => q.prompt && q.options.length >= 2);
    if (!questions.length || questions.some((q) => q.correct.length === 0)) return void toast.error(t('campus.quiz.needAnswers'));
    setBusy(true);
    try {
      await clientApi(`/lessons/${lessonId}/quiz`, { method: 'PUT', body: { passPct: pass, questions } });
      toast.success(t('campus.quiz.saved'));
      router.refresh();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!window.confirm(t('campus.quiz.deleteConfirm'))) return;
    try {
      await clientApi(`/lessons/${lessonId}/quiz`, { method: 'DELETE' });
      router.push(backHref);
    } catch (err) {
      toast.error(errorMessage(err));
    }
  }

  return (
    <div className="space-y-5">
      <div className="max-w-xs">
        <label htmlFor={`${id}-pass`} className={fieldClass.label}>{t('campus.quiz.passPct')}</label>
        <input id={`${id}-pass`} type="number" min={1} max={100} value={pass} onChange={(e) => setPass(Math.min(100, Math.max(1, Number(e.target.value) || 1)))} className={fieldClass.input} />
      </div>
      <ol className="space-y-4">
        {qs.map((q, i) => (
          <li key={i} className="space-y-3 rounded-2xl border border-line p-4">
            <div className="flex items-start gap-2">
              <span className="mt-2 text-sm text-subtle tabular-nums">{i + 1}.</span>
              <textarea aria-label={t('campus.quiz.prompt')} placeholder={t('campus.quiz.prompt')} value={q.prompt} rows={2} maxLength={1000} onChange={(e) => set(i, { prompt: e.target.value })} className={fieldClass.input} />
              <Button size="sm" variant="ghost" aria-label={t('campus.quiz.removeQuestion')} onClick={() => setQs((all) => all.filter((_, j) => j !== i))}><Trash2 size={14} /></Button>
            </div>
            <ul className="space-y-2">
              {q.options.map((o, k) => (
                <li key={k} className="flex items-center gap-2">
                  <input
                    type="checkbox" aria-label={t('campus.quiz.isCorrect')} checked={q.correct.includes(k)} className="size-4 accent-[var(--accent)]"
                    onChange={() => set(i, { correct: q.correct.includes(k) ? q.correct.filter((x) => x !== k) : [...q.correct, k] })}
                  />
                  <input
                    aria-label={t('campus.quiz.option', { n: k + 1 })} placeholder={t('campus.quiz.option', { n: k + 1 })} value={o} maxLength={300} className={fieldClass.input}
                    onChange={(e) => set(i, { options: q.options.map((x, j) => (j === k ? e.target.value : x)) })}
                  />
                  {q.options.length > 2 && (
                    <Button size="sm" variant="ghost" aria-label={t('campus.quiz.removeOption')} onClick={() => set(i, {
                      options: q.options.filter((_, j) => j !== k),
                      correct: q.correct.filter((x) => x !== k).map((x) => (x > k ? x - 1 : x)),
                    })}><Trash2 size={13} /></Button>
                  )}
                </li>
              ))}
            </ul>
            {q.options.length < 8 && <Button size="sm" variant="ghost" onClick={() => set(i, { options: [...q.options, ''] })}><Plus size={13} />{t('campus.quiz.addOption')}</Button>}
            <input aria-label={t('campus.quiz.explanation')} placeholder={t('campus.quiz.explanation')} value={q.explanation} maxLength={1000} onChange={(e) => set(i, { explanation: e.target.value })} className={fieldClass.input} />
          </li>
        ))}
      </ol>
      <p className="text-xs text-muted">{t('campus.quiz.editorHint')}</p>
      <div className="flex flex-wrap gap-2">
        {qs.length < 50 && <Button variant="secondary" onClick={() => setQs((all) => [...all, { prompt: '', options: ['', ''], correct: [0], explanation: '' }])}><Plus size={14} />{t('campus.quiz.addQuestion')}</Button>}
        <Button onClick={save} disabled={busy} data-testid="quiz-save">{busy && <Loader2 size={15} className="animate-spin" />}{t('campus.quiz.save')}</Button>
        {initial.length > 0 && <Button variant="ghost" onClick={remove}>{t('campus.quiz.delete')}</Button>}
      </div>
    </div>
  );
}
