import { QuizRunner } from '@/components/campus/quiz';
import { Badge, Card, EmptyState, LinkButton, PageHeader } from '@/components/ui/primitives';
import { api } from '@/lib/api';
import { ApiError } from '@/lib/errors';
import { pageContext } from '@/lib/page';
import { CheckCircle2, Lock } from 'lucide-react';

type StudentQuiz = {
  lessonId: string; passPct: number; editable: false; passed: boolean;
  questions: { id: string; prompt: string; options: string[]; multiple: boolean }[];
  attempts: { id: string; score: number; total: number; passed: boolean; createdAt: string }[];
};
type TeacherQuiz = { lessonId: string; passPct: number; editable: true; questions: { id: string; prompt: string; options: string[]; correct: number[]; explanation: string | null }[] };

/** The test after a lesson. Teachers see it with the right answers marked. */
export default async function LessonQuiz({ params, searchParams }: { params: Promise<{ lessonId: string }>; searchParams: Promise<{ course?: string }> }) {
  const [{ lessonId }, sp] = await Promise.all([params, searchParams]);
  const { t, d } = await pageContext();
  const course = /^[a-z0-9-]{1,120}$/.test(sp.course ?? '') ? sp.course : null;
  const back = course ? `/courses/${course}` : '/app/library';
  const quiz = await api<StudentQuiz | TeacherQuiz>(`/lessons/${lessonId}/quiz`).catch((err: unknown) => {
    if (err instanceof ApiError && (err.status === 404 || err.status === 403)) return err.code;
    throw err;
  });

  if (typeof quiz === 'string') {
    return (
      <EmptyState
        icon={<Lock size={20} />} title={quiz === 'COURSE_ACCESS_REQUIRED' ? t('campus.quiz.noAccess') : t('campus.quiz.none')}
        action={<LinkButton href={back}>{t('campus.quiz.back')}</LinkButton>}
      />
    );
  }

  if (quiz.editable) {
    return (
      <>
        <PageHeader title={t('campus.quiz.title')} description={t('campus.quiz.teacherView')} actions={<LinkButton href={back} variant="secondary" size="sm">{t('campus.quiz.back')}</LinkButton>} />
        <ol className="space-y-4">
          {quiz.questions.map((q, i) => (
            <li key={q.id}>
              <Card className="p-4">
                <p className="font-medium"><span className="me-2 text-subtle tabular-nums">{i + 1}.</span>{q.prompt}</p>
                <ul className="mt-2 space-y-1 text-sm">
                  {q.options.map((o, k) => <li key={k} className={q.correct.includes(k) ? 'flex items-center gap-1.5 text-positive' : 'ps-5 text-muted'}>{q.correct.includes(k) && <CheckCircle2 size={14} />}{o}</li>)}
                </ul>
                {q.explanation && <p className="mt-2 text-xs text-muted">{q.explanation}</p>}
              </Card>
            </li>
          ))}
        </ol>
      </>
    );
  }

  return (
    <>
      <PageHeader title={t('campus.quiz.title')} actions={<LinkButton href={back} variant="secondary" size="sm">{t('campus.quiz.back')}</LinkButton>} />
      {quiz.attempts.length > 0 && (
        <p className="mb-5 flex flex-wrap items-center gap-2 text-sm text-muted">
          {t('campus.quiz.attempts')}
          {quiz.attempts.slice(0, 5).map((a) => <Badge key={a.id} tone={a.passed ? 'positive' : 'neutral'}>{a.score}/{a.total} · {d(a.createdAt)}</Badge>)}
        </p>
      )}
      <QuizRunner lessonId={lessonId} questions={quiz.questions} passPct={quiz.passPct} passedBefore={quiz.passed} backHref={back} />
    </>
  );
}
