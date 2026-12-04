/**
 * The founders' tools for going live: staff invitations by email, and the launch reset that
 * removes every account and everything made with them before real people arrive.
 */
import { Injectable } from '@nestjs/common';
import { STAFF_ROLES } from '@faith/config';
import type { staffInviteBody } from '@faith/validators';
import type { z } from 'zod';
import type { AuthContext } from '../auth/context';
import { BackupService } from '../core/backup.service';
import { conflict, forbidden, notFound } from '../core/errors';
import { logger } from '../core/logger';
import { AuditService } from '../core/platform.services';
import { PrismaService } from '../core/prisma.service';
import { applyInvites } from '../identity/invites';

/**
 * Tables a launch reset keeps: the platform's own reference data and settings. Everything else
 * belongs to an account, or was made by one, and goes.
 */
export const RESET_KEEP = new Set([
  '_prisma_migrations', 'Role', 'Permission', 'RolePermission', 'SubscriptionPlan', 'FeatureEntitlement',
  'ProductCategory', 'PlatformSetting', 'FeatureFlag', 'Experiment', 'ExchangeRate', 'StaffInvite',
]);

const quote = (name: string) => `"${name.replace(/"/g, '""')}"`;

@Injectable()
export class StaffService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly backups: BackupService,
  ) {}

  private founder(a: AuthContext) {
    if (!a.roles.includes('super_admin')) throw forbidden('SUPER_ADMIN_REQUIRED');
  }

  async invites(a: AuthContext) {
    this.founder(a);
    const rows = await this.prisma.db.staffInvite.findMany({ orderBy: { createdAt: 'desc' }, take: 200 });
    const users = await this.prisma.db.user.findMany({
      where: { email: { in: rows.map((r) => r.email) } },
      select: { email: true, profile: { select: { displayName: true } }, roles: { select: { role: { select: { key: true } } } } },
    });
    return rows.map((r) => {
      const u = users.find((x) => x.email.toLowerCase() === r.email);
      return { ...r, account: u ? { name: u.profile?.displayName ?? null, roles: u.roles.map((x) => x.role.key) } : null };
    });
  }

  /**
   * Promises roles to an address. If its owner already has a proven account (a Google sign-in),
   * the roles are given at once; otherwise on their first proven sign-in.
   */
  async invite(a: AuthContext, body: z.infer<typeof staffInviteBody>) {
    this.founder(a);
    const email = body.email.toLowerCase();
    const invite = await this.prisma.db.staffInvite.upsert({
      where: { email },
      update: { roles: body.roles, note: body.note ?? null, createdById: a.user.id, claimedAt: null, claimedById: null },
      create: { email, roles: body.roles, note: body.note ?? null, createdById: a.user.id },
    });
    await this.audit.record({ actor: a.user, action: 'staff.invited', resourceType: 'StaffInvite', resourceId: invite.id, metadata: { email, roles: body.roles } });
    const existing = await this.prisma.db.user.findUnique({ where: { email }, select: { id: true, _count: { select: { accounts: true } } } });
    const granted = existing && existing._count.accounts > 0 ? await applyInvites(this.prisma.db, existing.id) : [];
    return { ...invite, granted };
  }

  async removeInvite(a: AuthContext, id: string) {
    this.founder(a);
    const invite = await this.prisma.db.staffInvite.findUnique({ where: { id } });
    if (!invite) throw notFound();
    await this.prisma.db.staffInvite.delete({ where: { id } });
    await this.audit.record({ actor: a.user, action: 'staff.invite_removed', resourceType: 'StaffInvite', resourceId: id, metadata: { email: invite.email } });
    return { removed: true };
  }

  /** What a launch reset would remove, counted, so the founder sees it before typing the phrase. */
  async resetPreview(a: AuthContext) {
    this.founder(a);
    const db = this.prisma.db;
    const [users, orders, products, courses, communities, organizations, staff] = await Promise.all([
      db.user.count(), db.order.count(), db.product.count(), db.course.count(), db.community.count(), db.organization.count(),
      db.userRole.findMany({
        where: { role: { key: { in: [...STAFF_ROLES] } }, user: { status: 'ACTIVE' } },
        select: { role: { select: { key: true } }, user: { select: { email: true } } },
      }),
    ]);
    const kept = new Map<string, Set<string>>();
    for (const s of staff) {
      if (s.user.email.endsWith('@faith.dev')) continue;
      const set = kept.get(s.user.email) ?? new Set<string>();
      set.add(s.role.key);
      kept.set(s.user.email, set);
    }
    return {
      counts: { users, orders, products, courses, communities, organizations },
      remembered: [...kept.entries()].map(([email, roles]) => ({ email, roles: [...roles] })),
    };
  }

  /**
   * Removes every account and everything made with them, the founder's own included, so the
   * platform opens empty. Before anything goes:
   *   1. an encrypted backup of the whole database is written to storage (no backup, no reset);
   *   2. every real staff member's roles are kept as an invitation to their email, so the founder
   *      and the team get their rights back when they sign in again with the same proven address.
   * Reference data (roles, plans, categories, settings, exchange rates) stays.
   */
  async reset(a: AuthContext, ip?: string) {
    this.founder(a);
    const backup = await this.backups.run();
    if (!backup) throw conflict('BACKUP_RUNNING');

    const db = this.prisma.db;
    const preview = await this.resetPreview(a);
    for (const r of preview.remembered) {
      const email = r.email.toLowerCase();
      const prior = await db.staffInvite.findUnique({ where: { email } });
      const roles = [...new Set([...(prior?.roles ?? []), ...r.roles])];
      await db.staffInvite.upsert({
        where: { email },
        update: { roles, claimedAt: null, claimedById: null, note: prior?.note ?? 'kept by the launch reset' },
        create: { email, roles, note: 'kept by the launch reset' },
      });
    }

    const tables = await db.$queryRaw<{ tablename: string }[]>`SELECT tablename FROM pg_tables WHERE schemaname = current_schema()`;
    const wipe = tables.map((t) => t.tablename).filter((t) => !RESET_KEEP.has(t));
    await db.$transaction(async (tx) => {
      await tx.$executeRawUnsafe(`SET LOCAL lock_timeout = '30s'`);
      // TRUNCATE skips row triggers, so the ledger's immutability guard does not stop it; that guard
      // is about changing history, and here the whole history is being archived and started over.
      await tx.$executeRawUnsafe(`TRUNCATE TABLE ${wipe.map(quote).join(', ')} RESTART IDENTITY CASCADE`);
      await tx.platformSetting.deleteMany({ where: { key: 'platform.demoData' } });
      await tx.featureFlag.updateMany({ data: { allowUsers: [] } });
      await tx.auditLog.create({
        data: {
          actorId: null, action: 'platform.launch_reset', resourceType: 'platform', ipAddress: ip,
          metadata: { by: a.user.email, backup: backup.name, removed: preview.counts, remembered: preview.remembered.length },
        },
      });
    }, { timeout: 120_000, maxWait: 20_000 });
    logger.warn({ backup: backup.name, tables: wipe.length }, 'launch reset: every account removed');
    return { backup: backup.name, removed: preview.counts, remembered: preview.remembered };
  }
}
