import { PostEditor, type OrgPost } from '@/components/campus/posts';
import { Card, PageHeader } from '@/components/ui/primitives';
import { api } from '@/lib/api';
import { pageContext } from '@/lib/page';

type Full = OrgPost & { id: string; orgId: string };

/** Editing a post: the public page serves its editors the whole post, drafts included. */
export default async function EditOrgPost({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { t } = await pageContext();
  const { post } = await api<{ post: { slug: string } }>(`/org-posts/${id}/entries`);
  const full = await api<Full>(`/news/${encodeURIComponent(post.slug)}`);
  return (
    <>
      <PageHeader title={t('campus.entries.edit')} description={full.title} />
      <Card className="p-5 sm:p-6"><PostEditor orgId={full.orgId} post={{ ...full, formFields: full.formFields ?? [] }} /></Card>
    </>
  );
}
