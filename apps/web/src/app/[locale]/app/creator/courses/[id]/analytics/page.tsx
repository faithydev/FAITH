import { Badge, Breadcrumbs, DataTable, EmptyState, PageHeader, SectionTitle, StatCard, cx } from '@/components/ui/primitives';
import { api } from '@/lib/api';
import { duration } from '@/lib/campus';
import { pageContext } from '@/lib/page';

type Quiz = { passPct: number; attempts: number; takers: number; passed: number; avgScorePct: number | null; questions: { id: string; prompt: string; answered: number; rightPct: number | null }[] };
type LessonStat = { id: string; title: string; section: string; durationSec: number | null; viewers: number; avgSeconds: number; watchedPct: number | null; completions: number; quiz: Quiz | null };
type Student = { userId: string; name: string; username: string; enrolledAt: string; completedAt: string | null; lessonsDone: number; watchedSeconds: number; lastSeen: string | null; quizzesPassed: number };
type Data = {
  course: { id: string; title: string; slug: string; status: string };
  totals: { enrolled: number; completed: number; lessons: number; viewers: number; watchedSeconds: number; quizzes: number; attempts: number };
  lessons: LessonStat[]; students: Student[];
};

const hours = (sec: number) => (sec >= 3600 ? `${(sec / 3600).toFixed(1)} h` : `${Math.round(sec / 60)} min`);

/** How a course is really followed: who watches each lesson and for how long, and how the tests go. */
export default async function CourseAnalytics({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { t, d } = await pageContext();
  const a = await api<Data>(`/creator/courses/${id}/analytics`);
  const quizLessons = a.lessons.filter((l) => l.quiz);
  return (
    <>
      <Breadcrumbs label={t('common.breadcrumbs')} items={[{ label: t('nav.items.courses'), href: '/app/creator/courses' }, { label: a.course.title, href: `/app/creator/courses/${a.course.id}` }, { label: t('campus.analytics.title') }]} />
      <PageHeader title={t('campus.analytics.title')} description={a.course.title} />
      <div className="mb-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label={t('campus.analytics.enrolled')} value={a.totals.enrolled} hint={t('campus.analytics.completedN', { n: a.totals.completed })} />
        <StatCard label={t('campus.analytics.viewers')} value={a.totals.viewers} />
        <StatCard label={t('campus.analytics.watched')} value={hours(a.totals.watchedSeconds)} />
        <StatCard label={t('campus.analytics.tests')} value={a.totals.quizzes} hint={t('campus.analytics.attemptsN', { n: a.totals.attempts })} />
      </div>

      <SectionTitle title={t('campus.analytics.lessons')} />
      {a.lessons.length === 0 ? <EmptyState title={t('campus.analytics.noLessons')} /> : (
        <DataTable
          caption={t('campus.analytics.lessons')} rows={a.lessons} rowKey={(l) => l.id}
          columns={[
            { header: t('campus.analytics.lesson'), cell: (l) => <span><span className="font-medium">{l.title}</span><span className="block text-xs text-muted">{l.section}{l.durationSec ? ` · ${duration(l.durationSec)}` : ''}</span></span> },
            { header: t('campus.analytics.viewers'), align: 'end', cell: (l) => l.viewers },
            { header: t('campus.analytics.avgWatch'), align: 'end', cell: (l) => (l.viewers ? duration(l.avgSeconds) : '—') },
            {
              header: t('campus.analytics.watchedPct'), align: 'end',
              cell: (l) => l.watchedPct === null ? '—' : (
                <span className="inline-flex items-center gap-2">
                  <span className="h-1.5 w-16 overflow-hidden rounded-full bg-surface-2"><span className="block h-full bg-neon" style={{ width: `${Math.min(100, l.watchedPct)}%` }} /></span>
                  <span className="tabular-nums">{l.watchedPct}%</span>
                </span>
              ),
            },
            { header: t('campus.analytics.completions'), align: 'end', cell: (l) => l.completions },
            {
              header: t('campus.analytics.test'), align: 'end',
              cell: (l) => l.quiz ? <span className="text-xs">{t('campus.analytics.testSummary', { passed: l.quiz.passed, takers: l.quiz.takers, avg: l.quiz.avgScorePct ?? 0 })}</span> : '—',
            },
          ]}
        />
      )}

      {quizLessons.length > 0 && (
        <section className="mt-10">
          <SectionTitle title={t('campus.analytics.questions')} />
          <p className="mb-3 text-sm text-muted">{t('campus.analytics.questionsBody')}</p>
          <div className="space-y-4">
            {quizLessons.map((l) => (
              <div key={l.id} className="card p-4">
                <p className="mb-2 flex flex-wrap items-center gap-2 text-sm font-medium">{l.title}<Badge>{t('campus.analytics.passMark', { pct: l.quiz!.passPct })}</Badge></p>
                <ol className="space-y-1.5 text-sm">
                  {l.quiz!.questions.map((q, i) => (
                    <li key={q.id} className="flex items-center gap-3">
                      <span className="w-6 text-subtle tabular-nums">{i + 1}.</span>
                      <span className="min-w-0 flex-1 truncate">{q.prompt}</span>
                      <span className={cx('tabular-nums', q.rightPct === null ? 'text-subtle' : q.rightPct < 50 ? 'text-negative' : q.rightPct < 75 ? 'text-warning' : 'text-positive')}>
                        {q.rightPct === null ? '—' : `${q.rightPct}%`}
                      </span>
                    </li>
                  ))}
                </ol>
              </div>
            ))}
          </div>
        </section>
      )}

      <section className="mt-10">
        <SectionTitle title={t('campus.analytics.students')} />
        {a.students.length === 0 ? <EmptyState title={t('campus.analytics.noStudents')} /> : (
          <DataTable
            caption={t('campus.analytics.students')} rows={a.students} rowKey={(s) => s.userId}
            columns={[
              { header: t('campus.person'), cell: (s) => <span><span className="font-medium">{s.name}</span><span className="block font-mono text-xs text-muted">@{s.username}</span></span> },
              { header: t('campus.analytics.progress'), align: 'end', cell: (s) => `${s.lessonsDone}/${a.totals.lessons}` },
              { header: t('campus.analytics.watched'), align: 'end', cell: (s) => hours(s.watchedSeconds) },
              { header: t('campus.analytics.testsPassed'), align: 'end', cell: (s) => `${s.quizzesPassed}/${a.totals.quizzes}` },
              { header: t('campus.lastSeen'), cell: (s) => (s.lastSeen ? d(s.lastSeen) : '—') },
              { header: t('campus.analytics.status'), cell: (s) => (s.completedAt ? <Badge tone="positive">{t('campus.completed')}</Badge> : <Badge>{t('campus.analytics.inProgress')}</Badge>) },
            ]}
          />
        )}
      </section>
    </>
  );
}
