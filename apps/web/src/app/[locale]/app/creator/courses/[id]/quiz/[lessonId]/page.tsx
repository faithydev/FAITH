import { QuizEditor } from '@/components/campus/quiz';
import { Breadcrumbs, Card, PageHeader } from '@/components/ui/primitives';
import { api } from '@/lib/api';
import { ApiError } from '@/lib/errors';
import { pageContext } from '@/lib/page';
import { notFound } from 'next/navigation';

type EditorLesson = { id: string; title: string };
type Course = { id: string; title: string; sections: { lessons: EditorLesson[] }[] };
type Quiz = { passPct: number; editable: boolean; questions: { prompt: string; options: string[]; correct: number[]; explanation: string | null }[] };

/** The teacher writes the test that follows a lesson. */
export default async function LessonQuizEditor({ params }: { params: Promise<{ id: string; lessonId: string }> }) {
  const { id, lessonId } = await params;
  const { t } = await pageContext();
  const courses = await api<Course[]>('/creator/courses');
  const course = courses.find((c) => c.id === id);
  const lesson = course?.sections.flatMap((s) => s.lessons).find((l) => l.id === lessonId);
  if (!course || !lesson) notFound();
  const quiz = await api<Quiz>(`/lessons/${lessonId}/quiz`).catch((err: unknown) => {
    if (err instanceof ApiError && err.status === 404) return null;
    throw err;
  });
  const initial = (quiz?.editable ? quiz.questions : []).map((q) => ({ prompt: q.prompt, options: q.options, correct: q.correct, explanation: q.explanation ?? '' }));
  return (
    <>
      <Breadcrumbs label={t('common.breadcrumbs')} items={[{ label: t('nav.items.courses'), href: '/app/creator/courses' }, { label: course.title, href: `/app/creator/courses/${course.id}` }, { label: lesson.title }]} />
      <PageHeader title={t('campus.quiz.editorTitle', { lesson: lesson.title })} description={t('campus.quiz.editorBody')} />
      <Card className="p-5 sm:p-6">
        <QuizEditor lessonId={lessonId} initial={initial} initialPass={quiz?.passPct ?? 60} backHref={`/app/creator/courses/${course.id}`} />
      </Card>
    </>
  );
}
