import type { PrismaClient } from '@faith/database';
import type { Tx } from '../core/prisma.service';

type Db = PrismaClient | Tx;

export type CourseRef = { id: string; creatorId: string; productId: string | null; orgId: string | null; membersFree: boolean };
/** Why someone may study a course: they made it, they teach where it belongs, they belong there, they bought it, or they joined it. */
export type CourseAccess = 'creator' | 'teacher' | 'member' | 'buyer' | 'enrolled' | null;

const TEACHING = new Set(['OWNER', 'ADMIN', 'MANAGER', 'TEACHER']);

/**
 * A course of a verified organization is open to the people who teach there, and to all its
 * members when the course says members study free. Otherwise a paid course needs an active
 * entitlement (a refund revokes it), and a free one an enrollment.
 */
export async function courseAccess(db: Db, c: CourseRef, userId: string): Promise<CourseAccess> {
  if (c.creatorId === userId) return 'creator';
  if (c.orgId) {
    const m = await db.organizationMember.findUnique({
      where: { orgId_userId: { orgId: c.orgId, userId } },
      select: { role: true, org: { select: { status: true } } },
    });
    if (m && m.org.status === 'VERIFIED') {
      if (TEACHING.has(m.role)) return 'teacher';
      if (c.membersFree) return 'member';
    }
  }
  if (!c.productId) {
    const e = await db.enrollment.findUnique({ where: { courseId_userId: { courseId: c.id, userId } }, select: { id: true } });
    return e ? 'enrolled' : null;
  }
  const ent = await db.digitalEntitlement.findFirst({
    where: { userId, productId: c.productId, status: 'ACTIVE', OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }] },
    select: { id: true },
  });
  return ent ? 'buyer' : null;
}

/**
 * Marks a lesson done for someone who has access. Members and buyers may not have an enrollment
 * yet: the first finished lesson creates it, so their progress counts like everyone else's.
 */
export async function markLessonDone(db: Db, courseId: string, lessonId: string, userId: string) {
  const enrollment = await db.enrollment.upsert({
    where: { courseId_userId: { courseId, userId } },
    update: {},
    create: { courseId, userId },
  });
  await db.lessonProgress.upsert({
    where: { enrollmentId_lessonId: { enrollmentId: enrollment.id, lessonId } },
    update: {},
    create: { enrollmentId: enrollment.id, lessonId },
  });
  const [total, done] = await Promise.all([
    db.lesson.count({ where: { section: { courseId } } }),
    db.lessonProgress.count({ where: { enrollmentId: enrollment.id } }),
  ]);
  if (done >= total && !enrollment.completedAt) {
    await db.enrollment.update({ where: { id: enrollment.id }, data: { completedAt: new Date() } });
  }
  return { completed: done, total, courseCompleted: done >= total };
}
