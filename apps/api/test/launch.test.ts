import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { BadgesService } from '../src/identity/badges';
import { TestApp } from './harness';

/**
 * The founder's launch reset: everything goes after a backup, and only the team the founder names
 * (the founder and super admins) gets staff rights back, by proving their address. It wipes every
 * table, so the other test files never share data with this one.
 */
describe('launch reset', () => {
  const t = new TestApp();
  beforeAll(async () => { await t.start(); });
  afterAll(async () => { await t.stop(); });

  const code = (r: { body: { error: { code: string } } }) => r.body.error.code;

  /** Registers an address and opens the link in its verification email: a proven address. */
  async function proven(email: string) {
    const agent = request.agent(t.app.getHttpServer());
    await agent.post('/v1/auth/register').send({ email, password: 'correct-horse-battery', displayName: 'Returning' }).expect(202);
    await agent.post('/v1/auth/verify-email').send({ token: await t.lastEmailToken(email) }).expect(200);
    return (await agent.get('/v1/me').expect(200)).body as { id: string; roles: string[]; permissions: string[]; badge: { kind: string; status: string } | null };
  }

  it("is the founder's alone, refuses an unknown founder address, and leaves only the named team", async () => {
    const founder = await t.signUp([], { displayName: 'Founder' });
    await t.makeStaff(founder.id, 'founder');
    const superAdmin = await t.signUp([], { displayName: 'Super' });
    await t.makeStaff(superAdmin.id, 'super_admin');
    const support = await t.signUp([], { displayName: 'Helper' });
    await t.makeStaff(support.id, 'support');
    await t.signUp(['sell']);

    // Super admins run the team, but only the founder promises super admin rights.
    await superAdmin.agent.post('/v1/admin/staff/invites').send({ email: 'night.shift@example.com', roles: ['dispatcher'] }).expect(200);
    expect(code(await superAdmin.agent.post('/v1/admin/staff/invites').send({ email: 'deputy@example.com', roles: ['super_admin'] }).expect(403))).toBe('FOUNDER_REQUIRED');
    await founder.agent.post('/v1/admin/staff/invites').send({ email: 'deputy@example.com', roles: ['super_admin'] }).expect(200);
    const deputy = (await t.db.staffInvite.findUniqueOrThrow({ where: { email: 'deputy@example.com' } })).id;
    expect(code(await superAdmin.agent.delete(`/v1/admin/staff/invites/${deputy}`).expect(403))).toBe('FOUNDER_REQUIRED');
    expect(code(await superAdmin.agent.post('/v1/admin/staff/invites').send({ email: 'deputy@example.com', roles: ['support'] }).expect(403))).toBe('FOUNDER_REQUIRED');
    // Nobody can promise the founder role.
    await founder.agent.post('/v1/admin/staff/invites').send({ email: 'heir@example.com', roles: ['founder'] }).expect(422);

    // The reset is the founder's alone.
    const body = { phrase: 'FAITH LAUNCH', confirm: true, founderEmail: founder.email, superAdmins: ['Olimova@Example.com', 'oyin@example.com'] };
    await superAdmin.agent.get('/v1/admin/staff/launch-reset').expect(403);
    await superAdmin.agent.post('/v1/admin/staff/launch-reset').send(body).expect(403);
    const preview = (await founder.agent.get('/v1/admin/staff/launch-reset').expect(200)).body as { counts: { users: number }; staff: { email: string; roles: string[] }[]; founderEmail: string };
    expect(preview.founderEmail).toBe(founder.email.toLowerCase());
    expect(preview.counts.users).toBeGreaterThanOrEqual(4);
    expect(preview.staff.map((s) => s.email)).toEqual(expect.arrayContaining([founder.email, superAdmin.email, support.email]));

    // A wrong phrase, the founder listed twice, a repeated address or an unknown founder address stop it.
    const reset = (b: object) => founder.agent.post('/v1/admin/staff/launch-reset').send(b);
    await reset({ ...body, phrase: 'faith launch' }).expect(422);
    await reset({ ...body, superAdmins: [founder.email] }).expect(422);
    await reset({ ...body, superAdmins: ['a@example.com', 'A@example.com'] }).expect(422);
    await reset({ ...body, superAdmins: ['1@x.uz', '2@x.uz', '3@x.uz', '4@x.uz', '5@x.uz', '6@x.uz'] }).expect(422);
    expect(code(await reset({ ...body, founderEmail: 'typo@example.com' }).expect(400))).toBe('FOUNDER_EMAIL_UNKNOWN');
    expect(await t.db.user.count()).toBe(preview.counts.users);

    const done = (await reset({ ...body, founderEmail: founder.email.toUpperCase() }).expect(200)).body as { backup: string; team: { email: string; roles: string[] }[] };
    expect(done.backup).toMatch(/^faith-\d{8}T\d{6}Z\.faithbk$/);
    expect(done.team).toEqual([
      { email: founder.email.toLowerCase(), roles: ['founder', 'super_admin'] },
      { email: 'olimova@example.com', roles: ['super_admin'] },
      { email: 'oyin@example.com', roles: ['super_admin'] },
    ]);
    // Every account and everything made with them is gone, sessions included; reference data stays.
    expect(await t.db.user.count()).toBe(0);
    expect(await t.db.product.count()).toBe(0);
    await founder.agent.get('/v1/me').expect(401);
    expect(await t.db.role.count({ where: { key: { in: ['founder', 'super_admin'] } } })).toBe(2);
    expect(await t.db.subscriptionPlan.count({ where: { key: 'pro' } })).toBe(1);
    // Only the named team is promised anything; the earlier invitations went.
    const invites = await t.db.staffInvite.findMany({ orderBy: { email: 'asc' }, select: { email: true, roles: true, claimedAt: true } });
    expect(invites.map((i) => [i.email, i.roles, i.claimedAt])).toEqual([
      ['olimova@example.com', ['super_admin'], null],
      ['oyin@example.com', ['super_admin'], null],
      [founder.email.toLowerCase(), ['founder', 'super_admin'], null],
    ]);
    expect(await t.db.auditLog.count({ where: { action: 'platform.launch_reset' } })).toBe(1);

    // Each comes back by proving their address: the founder with the founder's badge, a super admin without.
    const back = await proven(founder.email);
    expect(back.roles).toEqual(expect.arrayContaining(['founder', 'super_admin']));
    expect(back.permissions).toContain('admin.launch.reset');
    expect(back.badge).toMatchObject({ kind: 'founder', status: 'VERIFIED' });
    const olimova = await proven('olimova@example.com');
    expect(olimova.roles).toContain('super_admin');
    expect(olimova.roles).not.toContain('founder');
    expect(olimova.permissions).not.toContain('admin.launch.reset');
    expect(olimova.badge).toBeNull();
    // A former team member not on the list starts as a plain account.
    const helper = await proven(support.email);
    expect(helper.roles.filter((r) => r !== 'customer')).toEqual([]);
  });

  it('hands the founder role once to the only super admin who ran FAITH before the role existed', async () => {
    const boot = () => t.app.get(BadgesService).boot();
    await t.db.userRole.deleteMany({ where: { role: { key: { in: ['founder', 'super_admin'] } } } });
    await t.db.platformSetting.deleteMany({ where: { key: 'platform.founderRoleSince' } });

    // Two super admins: nobody is chosen.
    const first = await t.signUp();
    const second = await t.signUp();
    await t.makeStaff(first.id, 'super_admin');
    await t.makeStaff(second.id, 'super_admin');
    await boot();
    expect(await t.db.userRole.count({ where: { role: { key: 'founder' } } })).toBe(0);

    // The upgrade ran once, so a lone super admin later is never promoted.
    await t.db.userRole.deleteMany({ where: { userId: second.id } });
    await boot();
    expect(await t.db.userRole.count({ where: { role: { key: 'founder' } } })).toBe(0);

    // On a first start with exactly one super admin, that person becomes the founder, badge included.
    await t.db.platformSetting.deleteMany({ where: { key: 'platform.founderRoleSince' } });
    await boot();
    const roles = (await first.agent.get('/v1/me').expect(200)).body.roles as string[];
    expect(roles).toContain('founder');
    expect((await t.db.verifiedBadge.findUniqueOrThrow({ where: { userId: first.id } })).kind).toBe('founder');
    expect(await t.db.auditLog.count({ where: { action: 'founder.upgraded', resourceId: first.id } })).toBe(1);
  });
});
