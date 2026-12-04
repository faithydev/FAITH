import { LaunchReset } from '@/components/admin/launch-reset';
import { ActionButton, FormDialog } from '@/components/ui/client';
import { Badge, Card, DataTable, EmptyState, PageHeader, SectionTitle } from '@/components/ui/primitives';
import { api } from '@/lib/api';
import { pageContext } from '@/lib/page';

type Invite = {
  id: string; email: string; roles: string[]; note: string | null; createdAt: string; claimedAt: string | null;
  account: { name: string | null; roles: string[] } | null;
};
type Preview = { counts: Record<string, number>; staff: { email: string; roles: string[] }[]; founderEmail: string };

const INVITABLE = ['super_support', 'dispatcher', 'support', 'moderator', 'finance', 'admin'];
/** Roles only the founder promises or withdraws. */
const FOUNDER_GRANTS = ['founder', 'super_admin'];

/**
 * The team: who gets which staff role, by email. Roles reach the person when they sign in with that
 * address through Google (a proven address), never on a typed password alone.
 */
export default async function AdminStaff() {
  const { t, d, me } = await pageContext();
  const canReset = me.permissions.includes('admin.launch.reset');
  const founder = me.roles.includes('founder');
  const invitable = founder ? ['super_admin', ...INVITABLE] : INVITABLE;
  const [invites, preview] = await Promise.all([
    api<Invite[]>('/admin/staff/invites'),
    canReset ? api<Preview>('/admin/staff/launch-reset') : Promise.resolve(null),
  ]);
  return (
    <>
      <PageHeader
        title={t('admin.nav.staff')} description={t('admin.staff.body')}
        actions={
          <FormDialog
            trigger={t('admin.staff.invite')} title={t('admin.staff.invite')} description={t('admin.staff.inviteBody')}
            endpoint="/admin/staff/invites" submitLabel={t('admin.staff.invite')} success={t('admin.staff.invited')}
            fields={[
              { name: 'email', label: t('admin.staff.email'), type: 'email', required: true, autoComplete: 'off' },
              { name: 'roles', label: t('admin.staff.roles'), type: 'checkboxes', options: invitable.map((r) => ({ value: r, label: t(`app.roles.${r}`) })), defaultValue: ['super_support'] },
              { name: 'note', label: t('admin.staff.note'), hint: t('admin.staff.noteHint') },
            ]}
          />
        }
      />
      <Card className="mb-8 space-y-2 p-5 text-sm">
        <p className="font-medium">{t('admin.staff.rolesTitle')}</p>
        <ul className="space-y-1 text-muted">
          {[...FOUNDER_GRANTS, ...INVITABLE].map((r) => <li key={r}><span className="font-medium text-ink">{t(`app.roles.${r}`)}</span> — {t(`admin.staff.roleHints.${r}`)}</li>)}
        </ul>
      </Card>

      <SectionTitle title={t('admin.staff.invites')} />
      {invites.length === 0 ? <EmptyState title={t('admin.staff.none')} /> : (
        <DataTable
          caption={t('admin.staff.invites')} rows={invites} rowKey={(i) => i.id}
          columns={[
            { header: t('admin.staff.email'), cell: (i) => <span><span className="font-mono text-sm">{i.email}</span>{i.note && <span className="block text-xs text-muted">{i.note}</span>}</span> },
            { header: t('admin.staff.roles'), cell: (i) => <span className="flex flex-wrap gap-1">{i.roles.map((r) => <Badge key={r} tone="accent">{t(`app.roles.${r}`)}</Badge>)}</span> },
            {
              header: t('admin.staff.state'),
              cell: (i) => i.claimedAt
                ? <Badge tone="positive">{t('admin.staff.claimed', { date: d(i.claimedAt) })}</Badge>
                : <span className="text-xs text-muted">{i.account ? t('admin.staff.waitingGoogle') : t('admin.staff.waitingSignup')}</span>,
            },
            {
              header: '', align: 'end',
              cell: (i) => (founder || !i.roles.some((r) => FOUNDER_GRANTS.includes(r))) && (
                <ActionButton
                  endpoint={`/admin/staff/invites/${i.id}`} method="DELETE" variant="ghost" label={t('admin.staff.remove')}
                  confirm={{ title: t('admin.staff.remove'), body: t('admin.staff.removeBody', { email: i.email }), danger: true }}
                />
              ),
            },
          ]}
        />
      )}

      {preview && (
        <section className="mt-12">
          <SectionTitle title={t('admin.staff.launchTitle')} />
          <LaunchReset preview={preview} />
        </section>
      )}
    </>
  );
}
