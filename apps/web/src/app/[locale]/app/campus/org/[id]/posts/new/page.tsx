import { PostEditor } from '@/components/campus/posts';
import { Breadcrumbs, Card, PageHeader } from '@/components/ui/primitives';
import { api } from '@/lib/api';
import { pageContext } from '@/lib/page';

type Org = { id: string; name: string; status: string };

export default async function NewOrgPost({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { t } = await pageContext();
  const org = await api<Org>(`/orgs/${id}/manage`);
  return (
    <>
      <Breadcrumbs label={t('campus.title')} items={[{ label: t('campus.title'), href: '/app/campus' }, { label: org.name, href: `/app/campus/org/${org.id}` }, { label: t('campus.manageNews'), href: `/app/campus/org/${org.id}/posts` }, { label: t('campus.newPost') }]} />
      <PageHeader title={t('campus.newPost')} description={org.status === 'VERIFIED' ? undefined : t('campus.postsDraftOnly')} />
      <Card className="p-5 sm:p-6"><PostEditor orgId={org.id} /></Card>
    </>
  );
}
