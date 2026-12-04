import { ActionButton } from '@/components/ui/client';
import { DataTable, EmptyState, PageHeader, cx } from '@/components/ui/primitives';
import { Link } from '@/i18n/navigation';
import { api } from '@/lib/api';
import { pageContext } from '@/lib/page';

type Row = {
  id: string; title: string; views: number; visibility: string; status: string; createdAt: string;
  owner: { email: string; profile: { displayName: string; username: string } | null }; org: { name: string } | null;
};
const TABS = ['VISIBLE', 'HIDDEN', 'REMOVED'] as const;

/** Video moderation: hide or remove what breaks the rules; the owner is told. */
export default async function AdminVideos({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const sp = await searchParams;
  const tab = TABS.includes(sp.status as (typeof TABS)[number]) ? (sp.status as (typeof TABS)[number]) : 'VISIBLE';
  const { t, d } = await pageContext();
  const rows = await api<Row[]>(`/admin/videos?status=${tab}`);
  return (
    <>
      <PageHeader title={t('admin.nav.videos')} description={t('admin.videos.body')} />
      <nav aria-label={t('admin.nav.videos')} className="mb-4 flex gap-1.5">
        {TABS.map((s) => (
          <Link key={s} href={`/admin/videos?status=${s}`} className={cx('rounded-full border px-3 py-1 text-sm', tab === s ? 'border-accent bg-accent-soft text-ink' : 'border-line text-muted hover:text-ink')}>
            {t(`campus.videoStatus.${s}`)}
          </Link>
        ))}
      </nav>
      {rows.length === 0 ? <EmptyState title={t('admin.queueEmpty')} /> : (
        <DataTable
          caption={t('admin.nav.videos')} rows={rows} rowKey={(r) => r.id}
          columns={[
            { header: t('campus.videos.title'), cell: (r) => <span><Link href={`/videos/${r.id}`} className="font-medium hover:text-neon">{r.title}</Link><span className="block text-xs text-muted">{r.org?.name ?? ''}</span></span> },
            { header: t('admin.videos.owner'), cell: (r) => <span><span>{r.owner.profile?.displayName}</span><span className="block font-mono text-xs text-muted">{r.owner.email}</span></span> },
            { header: t('campus.videos.visibility'), cell: (r) => t(`campus.videos.vis.${r.visibility}`) },
            { header: t('admin.videos.views'), align: 'end', cell: (r) => r.views },
            { header: t('app.orders.date'), cell: (r) => d(r.createdAt) },
            {
              header: '', align: 'end',
              cell: (r) => (
                <span className="flex justify-end gap-1.5">
                  {r.status !== 'VISIBLE' && <ActionButton endpoint={`/admin/videos/${r.id}`} method="PATCH" body={{ status: 'VISIBLE' }} label={t('admin.videos.restore')} />}
                  {r.status !== 'HIDDEN' && <ActionButton endpoint={`/admin/videos/${r.id}`} method="PATCH" body={{ status: 'HIDDEN' }} label={t('admin.videos.hide')} variant="ghost" />}
                  {r.status !== 'REMOVED' && (
                    <ActionButton
                      endpoint={`/admin/videos/${r.id}`} method="PATCH" body={{ status: 'REMOVED' }} label={t('admin.videos.remove')} variant="ghost"
                      confirm={{ title: t('admin.videos.remove'), body: t('admin.videos.removeBody'), danger: true }}
                    />
                  )}
                </span>
              ),
            },
          ]}
        />
      )}
    </>
  );
}
