/**
 * What happens after a lesson's video: a short test, and what the teacher learns from both.
 *
 * The player sends a beat every few seconds while it plays; the server adds only the time that can
 * really have passed since the last beat, so a script cannot claim hours in a minute. A test is
 * graded on the server; the right answers leave it only once the person has passed.
 */
import { Injectable } from '@nestjs/common';
import type { OrgRole } from '@faith/database';
import type { courseOrgBody, lessonBeatBody, quizAttemptBody, quizBody } from '@faith/validators';
import type { z } from 'zod';
import { badRequest, conflict, forbidden, notFound } from '../core/errors';
import { AuditService } from '../core/platform.services';
import { PrismaService } from '../core/prisma.service';
import { courseAccess, markLessonDone, type CourseAccess } from './access';

const TEACHING: OrgRole[] = ['OWNER', 'ADMIN', 'MANAGER', 'TEACHER'];
/** Slack on top of the wall-clock time between two beats (network, a paused tab waking up). */
const BEAT_SLACK = 5;

const sameSet = (a: number[], b: number[]) => a.length === b.length && a.every((x) => b.includes(x));

@Injectable()
export class LearningService {
  constructor(private readonly prisma: PrismaService, private readonly audit: AuditService) {}

  private async lesson(lessonId: string) {
    const l = await this.prisma.db.lesson.findUnique({
      where: { id: lessonId },
      include: { section: { include: { course: true } }, quiz: { include: { questions: { orderBy: { position: 'asc' } } } } },
    });
    if (!l) throw notFound('LESSON_NOT_FOUND');
    return l;
  }

  /** The course's maker, or a teacher of the verified organization it belongs to. */
  private async canTeach(course: { creatorId: string; orgId: string | null }, userId: string) {
    if (course.creatorId === userId) return true;
    if (!course.orgId) return false;
    const m = await this.prisma.db.organizationMember.findUnique({
      where: { orgId_userId: { orgId: course.orgId, userId } },
      select: { role: true, org: { select: { status: true } } },
    });
    return !!m && m.org.status === 'VERIFIED' && TEACHING.includes(m.role);
  }

  private async studentAccess(lesson: Awaited<ReturnType<LearningService['lesson']>>, userId: string): Promise<CourseAccess> {
    const course = lesson.section.course;
    if (course.status !== 'PUBLISHED' && course.creatorId !== userId) throw notFound('LESSON_NOT_FOUND');
    if (lesson.isPreview) return (await courseAccess(this.prisma.db, course, userId)) ?? 'enrolled';
    return courseAccess(this.prisma.db, course, userId);
  }

  // --- The test ------------------------------------------------------------------------------

  /**
   * A teacher sees the whole test with its answers, to edit it. A student sees the questions only,
   * with their own attempts; the answers come with an attempt that passes.
   */
  async quiz(lessonId: string, userId: string) {
    const l = await this.lesson(lessonId);
    if (!l.quiz) throw notFound('QUIZ_NOT_FOUND');
    if (await this.canTeach(l.section.course, userId)) {
      return { lessonId, passPct: l.quiz.passPct, editable: true, questions: l.quiz.questions.map((q) => ({ id: q.id, prompt: q.prompt, options: q.options, correct: q.correct, explanation: q.explanation })) };
    }
    if (!(await this.studentAccess(l, userId))) throw forbidden('COURSE_ACCESS_REQUIRED');
    const attempts = await this.prisma.db.quizAttempt.findMany({
      where: { quizId: l.quiz.id, userId }, orderBy: { createdAt: 'desc' }, take: 20,
      select: { id: true, score: true, total: true, passed: true, createdAt: true },
    });
    return {
      lessonId, passPct: l.quiz.passPct, editable: false,
      questions: l.quiz.questions.map((q) => ({ id: q.id, prompt: q.prompt, options: q.options, multiple: q.correct.length > 1 })),
      attempts, passed: attempts.some((a) => a.passed),
    };
  }

  async saveQuiz(lessonId: string, userId: string, body: z.infer<typeof quizBody>) {
    const l = await this.lesson(lessonId);
    if (!(await this.canTeach(l.section.course, userId))) throw notFound('LESSON_NOT_FOUND');
    await this.prisma.tx(async (tx) => {
      const quiz = await tx.lessonQuiz.upsert({ where: { lessonId }, update: { passPct: body.passPct }, create: { lessonId, passPct: body.passPct } });
      // Old attempts keep their score; their answers refer to the questions as they were.
      await tx.quizQuestion.deleteMany({ where: { quizId: quiz.id } });
      await tx.quizQuestion.createMany({
        data: body.questions.map((q, i) => ({
          quizId: quiz.id, position: i, prompt: q.prompt, options: q.options,
          correct: [...new Set(q.correct)].sort((a, b) => a - b), explanation: q.explanation ?? null,
        })),
      });
    });
    await this.audit.record({ actor: { id: userId }, action: 'lesson.quiz_saved', resourceType: 'Lesson', resourceId: lessonId, metadata: { questions: body.questions.length } });
    return this.quiz(lessonId, userId);
  }

  async deleteQuiz(lessonId: string, userId: string) {
    const l = await this.lesson(lessonId);
    if (!(await this.canTeach(l.section.course, userId))) throw notFound('LESSON_NOT_FOUND');
    await this.prisma.db.lessonQuiz.deleteMany({ where: { lessonId } });
    return { status: 'ok' };
  }

  /** Graded here. Passing also marks the lesson done. */
  async attempt(lessonId: string, userId: string, body: z.infer<typeof quizAttemptBody>) {
    const l = await this.lesson(lessonId);
    if (!l.quiz || l.quiz.questions.length === 0) throw notFound('QUIZ_NOT_FOUND');
    if (!(await this.studentAccess(l, userId)) && !(await this.canTeach(l.section.course, userId))) throw forbidden('COURSE_ACCESS_REQUIRED');
    const questions = l.quiz.questions;
    const unknown = Object.keys(body.answers).filter((id) => !questions.some((q) => q.id === id));
    if (unknown.length) throw conflict('QUIZ_CHANGED');
    let score = 0;
    const results = questions.map((q) => {
      const chosen = [...new Set(body.answers[q.id] ?? [])].filter((i) => i < q.options.length);
      const right = chosen.length > 0 && sameSet(chosen, q.correct);
      if (right) score += 1;
      return { questionId: q.id, chosen, right };
    });
    const total = questions.length;
    const passed = score * 100 >= l.quiz.passPct * total;
    const row = await this.prisma.db.quizAttempt.create({
      data: { quizId: l.quiz.id, userId, answers: Object.fromEntries(results.map((r) => [r.questionId, r.chosen])), score, total, passed },
    });
    const progress = passed ? await markLessonDone(this.prisma.db, l.section.course.id, lessonId, userId) : null;
    return {
      id: row.id, score, total, passed, passPct: l.quiz.passPct, progress,
      // The answers and explanations come once the test is passed, so a retry cannot simply copy them.
      results: results.map((r) => {
        const q = questions.find((x) => x.id === r.questionId)!;
        return passed ? { ...r, correct: q.correct, explanation: q.explanation } : r;
      }),
    };
  }

  // --- Watching ------------------------------------------------------------------------------

  async beat(lessonId: string, userId: string, body: z.infer<typeof lessonBeatBody>) {
    const l = await this.lesson(lessonId);
    if (!(await this.studentAccess(l, userId))) return { status: 'ignored' };
    const now = new Date();
    const prev = await this.prisma.db.lessonView.findUnique({ where: { lessonId_userId: { lessonId, userId } } });
    const elapsed = prev ? Math.max(0, Math.round((now.getTime() - prev.lastAt.getTime()) / 1000)) + BEAT_SLACK : body.seconds;
    const add = Math.min(body.seconds, elapsed);
    const durationSec = body.durationSec ?? prev?.durationSec ?? l.durationSec ?? null;
    await this.prisma.db.lessonView.upsert({
      where: { lessonId_userId: { lessonId, userId } },
      update: { seconds: { increment: add }, positionSec: body.positionSec, durationSec, lastAt: now },
      create: { lessonId, userId, seconds: add, positionSec: body.positionSec, durationSec, firstAt: now, lastAt: now },
    });
    // The lesson's own length, learned from the first player that knows it.
    if (body.durationSec && !l.durationSec) await this.prisma.db.lesson.update({ where: { id: lessonId }, data: { durationSec: body.durationSec } });
    return { status: 'ok' };
  }

  /** Where the person stopped, so the player can continue from there. */
  async position(lessonId: string, userId: string) {
    const v = await this.prisma.db.lessonView.findUnique({ where: { lessonId_userId: { lessonId, userId } }, select: { positionSec: true, seconds: true, durationSec: true } });
    return v ?? { positionSec: 0, seconds: 0, durationSec: null };
  }

  // --- The teacher's view --------------------------------------------------------------------

  async analytics(courseId: string, userId: string) {
    const db = this.prisma.db;
    const course = await db.course.findUnique({
      where: { id: courseId },
      include: { sections: { orderBy: { position: 'asc' }, include: { lessons: { orderBy: { position: 'asc' }, include: { quiz: { include: { questions: { orderBy: { position: 'asc' } } } } } } } } },
    });
    if (!course || !(await this.canTeach(course, userId))) throw notFound('COURSE_NOT_FOUND');
    const lessons = course.sections.flatMap((s) => s.lessons.map((l) => ({ ...l, sectionTitle: s.title })));
    const lessonIds = lessons.map((l) => l.id);
    const quizIds = lessons.flatMap((l) => (l.quiz ? [l.quiz.id] : []));

    const [enrollments, views, progress, attempts] = await Promise.all([
      db.enrollment.findMany({
        where: { courseId }, orderBy: { createdAt: 'desc' }, take: 1000,
        select: { id: true, createdAt: true, completedAt: true, userId: true, user: { select: { profile: { select: { displayName: true, username: true } } } }, _count: { select: { progress: true } } },
      }),
      db.lessonView.findMany({ where: { lessonId: { in: lessonIds } }, select: { lessonId: true, userId: true, seconds: true, positionSec: true, durationSec: true, lastAt: true }, take: 50_000 }),
      db.lessonProgress.groupBy({ by: ['lessonId'], where: { lessonId: { in: lessonIds } }, _count: true }),
      db.quizAttempt.findMany({ where: { quizId: { in: quizIds } }, orderBy: { createdAt: 'asc' }, select: { quizId: true, userId: true, score: true, total: true, passed: true, answers: true }, take: 50_000 }),
    ]);

    const perLesson = lessons.map((l) => {
      const v = views.filter((x) => x.lessonId === l.id);
      const length = l.durationSec ?? v.find((x) => x.durationSec)?.durationSec ?? null;
      const watchedPct = length && v.length ? Math.round((v.reduce((a, x) => a + Math.min(x.seconds, length), 0) / (v.length * length)) * 100) : null;
      const quiz = l.quiz;
      const att = quiz ? attempts.filter((a) => a.quizId === quiz.id) : [];
      // Each person's last attempt says where they stand; per question, how many of them got it right.
      const last = new Map<string, (typeof att)[number]>();
      for (const a of att) last.set(a.userId, a);
      const lastList = [...last.values()];
      return {
        id: l.id, title: l.title, section: l.sectionTitle, durationSec: length,
        viewers: v.length, avgSeconds: v.length ? Math.round(v.reduce((a, x) => a + x.seconds, 0) / v.length) : 0, watchedPct,
        completions: progress.find((p) => p.lessonId === l.id)?._count ?? 0,
        quiz: quiz ? {
          passPct: quiz.passPct, attempts: att.length, takers: last.size,
          passed: new Set(att.filter((a) => a.passed).map((a) => a.userId)).size,
          avgScorePct: lastList.length ? Math.round((lastList.reduce((a, x) => a + x.score / Math.max(1, x.total), 0) / lastList.length) * 100) : null,
          questions: quiz.questions.map((q) => {
            const answered = lastList.filter((a) => Array.isArray((a.answers as Record<string, number[]>)[q.id]));
            const right = answered.filter((a) => sameSet((a.answers as Record<string, number[]>)[q.id] ?? [], q.correct)).length;
            return { id: q.id, prompt: q.prompt, answered: answered.length, rightPct: answered.length ? Math.round((right / answered.length) * 100) : null };
          }),
        } : null,
      };
    });

    const students = enrollments.map((e) => {
      const mine = views.filter((v) => v.userId === e.userId);
      const tries = attempts.filter((a) => a.userId === e.userId);
      const lastSeen = mine.reduce<Date | null>((a, v) => (!a || v.lastAt > a ? v.lastAt : a), null);
      return {
        userId: e.userId, name: e.user.profile?.displayName ?? '', username: e.user.profile?.username ?? '',
        enrolledAt: e.createdAt, completedAt: e.completedAt, lessonsDone: e._count.progress,
        watchedSeconds: mine.reduce((a, v) => a + v.seconds, 0), lastSeen,
        quizzesPassed: new Set(tries.filter((a) => a.passed).map((a) => a.quizId)).size,
      };
    });

    return {
      course: { id: course.id, title: course.title, slug: course.slug, status: course.status },
      totals: {
        enrolled: enrollments.length, completed: enrollments.filter((e) => e.completedAt).length, lessons: lessons.length,
        viewers: new Set(views.map((v) => v.userId)).size, watchedSeconds: views.reduce((a, v) => a + v.seconds, 0),
        quizzes: quizIds.length, attempts: attempts.length,
      },
      lessons: perLesson, students,
    };
  }

  /** A creator who teaches at a verified organization puts the course under its name. */
  async setCourseOrg(courseId: string, userId: string, body: z.infer<typeof courseOrgBody>) {
    const course = await this.prisma.db.course.findUnique({ where: { id: courseId } });
    if (!course || course.creatorId !== userId) throw notFound('COURSE_NOT_FOUND');
    if (body.orgId) {
      const m = await this.prisma.db.organizationMember.findUnique({
        where: { orgId_userId: { orgId: body.orgId, userId } },
        select: { role: true, org: { select: { status: true } } },
      });
      if (!m || !TEACHING.includes(m.role)) throw forbidden('ORG_ROLE_REQUIRED');
      if (m.org.status !== 'VERIFIED') throw conflict('ORGANIZATION_NOT_VERIFIED');
    } else if (body.membersFree) throw badRequest('ORGANIZATION_REQUIRED');
    const row = await this.prisma.db.course.update({
      where: { id: courseId },
      data: { orgId: body.orgId, membersFree: body.orgId ? body.membersFree : false },
      select: { id: true, orgId: true, membersFree: true },
    });
    await this.audit.record({ actor: { id: userId }, action: 'course.org_set', resourceType: 'Course', resourceId: courseId, metadata: { orgId: body.orgId, membersFree: row.membersFree } });
    return row;
  }
}
