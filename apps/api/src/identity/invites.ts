/**
 * Staff rights promised to an email address. They are applied only once the address is proven:
 * by Google or Apple, or by the link in a verification email. Typing someone's address into a
 * sign-up form therefore gives nothing. Each invitation is used once, so a role an administrator
 * later takes away does not come back on the next sign-in.
 */
import { FOUNDER_ROLE } from '@faith/config';
import type { PrismaClient } from '@faith/database';
import { logger } from '../core/logger';

export async function applyInvites(db: PrismaClient, userId: string): Promise<string[]> {
  const user = await db.user.findUnique({ where: { id: userId }, select: { email: true, status: true } });
  if (!user || user.status !== 'ACTIVE') return [];
  const invite = await db.staffInvite.findUnique({ where: { email: user.email.toLowerCase() } });
  if (!invite || invite.claimedAt) return [];
  const granted: string[] = [];
  for (const key of invite.roles) {
    const role = await db.role.findUnique({ where: { key } });
    if (!role) continue;
    await db.userRole.upsert({ where: { userId_roleId: { userId, roleId: role.id } }, update: {}, create: { userId, roleId: role.id } });
    granted.push(key);
  }
  // Only the launch reset's team list promises the founder role; it comes with the founder's badge.
  if (granted.includes(FOUNDER_ROLE)) {
    const now = new Date();
    await db.verifiedBadge.upsert({
      where: { userId },
      update: { kind: 'founder', status: 'VERIFIED', verifiedAt: now, grantAt: now },
      create: { userId, kind: 'founder', status: 'VERIFIED', verifiedAt: now, grantAt: now },
    });
  }
  await db.staffInvite.update({ where: { id: invite.id }, data: { claimedAt: new Date(), claimedById: userId } });
  if (granted.length) {
    await db.notification.create({ data: { userId, kind: 'staff.granted', params: { roles: granted.join(', ') }, href: '/admin' } });
    await db.auditLog.create({ data: { actorId: userId, action: 'staff.invite_claimed', resourceType: 'User', resourceId: userId, metadata: { roles: granted } } });
    logger.info({ userId, roles: granted }, 'staff invitation claimed');
  }
  return granted;
}
