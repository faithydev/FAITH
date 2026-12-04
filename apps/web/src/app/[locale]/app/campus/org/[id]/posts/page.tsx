import { PostTile } from '@/components/campus/cards';
import { Breadcrumbs, EmptyState, LinkButton, PageHeader } from '@/components/ui/primitives';
import { api } from '@/lib/api';
import type { PostCard } from '@/lib/campus';
import { pageContext } from '@/lib/page';
import { Plus } from 'lucide-react';

type Org = { id: string; name: string; status: string };

/** The organization's news, events and competitions, drafts included, each opening its applications. */
export default async function OrgPosts({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { t } = await pageContext();
  const [org, posts] = await Promise.all([api<Org>(`/orgs/${id}/manage`), api<PostCard[]>(`/orgs/${id}/posts`)]);
  return (
    <>
      <Breadcrumbs label={t('campus.title')} items={[{ label: t('campus.title'), href: '/app/campus' }, { label: org.name, href: `/app/campus/org/${org.id}` }, { label: t('campus.manageNews') }]} />
      <PageHeader
        title={t('campus.manageNews')} description={org.status === 'VERIFIED' ? t('campus.postsBody') : t('campus.postsDraftOnly')}
        actions={<LinkButton href={`/app/campus/org/${org.id}/posts/new`} size="sm"><Plus size={15} />{t('campus.newPost')}</LinkButton>}
      />
      {posts.length === 0 ? <EmptyState title={t('campus.noPosts')} description={t('campus.noPostsBody')} /> : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {posts.map((p) => <PostTile key={p.id} post={p} href={`/app/campus/posts/${p.id}`} />)}
        </div>
      )}
    </>
  );
}
