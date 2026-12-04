import { EntryDecision } from '@/components/campus/org';
import type { FormField } from '@/components/campus/posts';
import { ActionButton } from '@/components/ui/client';
import { Badge, EmptyState, LinkButton, PageHeader, StatCard, StatusBadge } from '@/components/ui/primitives';
import { api } from '@/lib/api';
import { pageContext } from '@/lib/page';
import { Download, ExternalLink, FileDown, Pencil } from 'lucide-react';

type Entry = {
  id: string; status: string; answers: Record<string, string | number | boolean> | null; submissionUrl: string | null; hasFile: boolean; note: string | null;
  score: number | null; rank: number | null; createdAt: string; decidedAt: string | null;
  person: { name: string; username: string; email: string | null; member: { role: string; studentNumber: string | null; group: string | null; department: string | null } | null };
};
type Data = { post: { id: string; slug: string; kind: string; title: string; formFields: FormField[] | null; capacity: number | null; resultsAt: string | null }; entries: Entry[] };

/** Who applied to an event or entered a competition, with their answers, and the organizer's decisions. */
export default async function PostEntries({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { t, d } = await pageContext();
  const { post, entries } = await api<Data>(`/org-posts/${id}/entries`);
  const fields = post.formFields ?? [];
  const competition = post.kind === 'COMPETITION';
  const count = (s: string) => entries.filter((e) => e.status === s).length;
  const answer = (v: string | number | boolean | undefined) => (v === true ? '✓' : v === undefined || v === '' ? '—' : String(v));

  return (
    <>
      <PageHeader
        title={post.title} description={t(`campus.kinds.${post.kind}`)}
        actions={
          <div className="flex flex-wrap gap-2">
            <LinkButton href={`/news/${post.slug}`} variant="ghost" size="sm"><ExternalLink size={14} />{t('campus.entries.view')}</LinkButton>
            <LinkButton href={`/app/campus/posts/${post.id}/edit`} variant="secondary" size="sm"><Pencil size={14} />{t('campus.entries.edit')}</LinkButton>
            {entries.length > 0 && <a href={`/api/v1/org-posts/${post.id}/entries.csv`} className="fx-btn fx-secondary fx-sm"><Download size={14} />{t('campus.entries.csv')}</a>}
            {competition && (
              <ActionButton
                endpoint={`/org-posts/${post.id}/results`} body={{ publish: !post.resultsAt }} variant={post.resultsAt ? 'ghost' : 'primary'}
                label={post.resultsAt ? t('campus.entries.hideResults') : t('campus.entries.publishResults')}
                confirm={post.resultsAt ? undefined : { title: t('campus.entries.publishResults'), body: t('campus.entries.publishBody') }}
              />
            )}
            <ActionButton
              endpoint={`/org-posts/${post.id}`} method="DELETE" variant="ghost" label={t('campus.entries.delete')} redirectTo="/app/campus"
              confirm={{ title: t('campus.entries.delete'), body: t('campus.entries.deleteBody'), danger: true }}
            />
          </div>
        }
      />
      <div className="mb-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label={t('campus.entries.total')} value={entries.filter((e) => e.status !== 'WITHDRAWN').length} hint={post.capacity ? t('campus.entries.capacity', { n: post.capacity }) : undefined} />
        <StatCard label={t('campus.entries.statuses.ACCEPTED')} value={count('ACCEPTED')} />
        <StatCard label={t('campus.entries.statuses.SUBMITTED')} value={count('SUBMITTED')} />
        <StatCard label={t('campus.entries.statuses.WAITLISTED')} value={count('WAITLISTED')} />
      </div>
      {competition && post.resultsAt && <p className="mb-4 text-sm text-positive">{t('campus.entries.resultsOut', { date: d(post.resultsAt) })}</p>}

      {entries.length === 0 ? <EmptyState title={t('campus.entries.none')} /> : (
        <ul className="space-y-3">
          {entries.map((e) => (
            <li key={e.id} className="card space-y-2 p-4 text-sm" data-testid="entry">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-medium">{e.person.name}</span>
                <span className="font-mono text-xs text-muted">@{e.person.username}</span>
                {e.person.email && <span className="text-xs text-muted">{e.person.email}</span>}
                {e.person.member && <Badge>{[t(`campus.org.roles.${e.person.member.role}`), e.person.member.group, e.person.member.studentNumber].filter(Boolean).join(' · ')}</Badge>}
                {e.rank && <Badge tone="warning">#{e.rank}</Badge>}
                {e.score !== null && <Badge tone="accent">{t('campus.entries.scoreValue', { n: e.score })}</Badge>}
                <span className="ms-auto text-xs text-subtle">{d(e.createdAt)}</span>
                <StatusBadge status={e.status} label={t(`campus.entries.statuses.${e.status}`)} />
              </div>
              {fields.length > 0 && (
                <dl className="grid gap-x-4 gap-y-1 sm:grid-cols-2">
                  {fields.map((f) => (
                    <div key={f.key} className="min-w-0">
                      <dt className="text-xs text-muted">{f.label}</dt>
                      <dd className="break-words">{answer(e.answers?.[f.key])}</dd>
                    </div>
                  ))}
                </dl>
              )}
              {(e.submissionUrl || e.hasFile) && (
                <p className="flex flex-wrap gap-3 text-xs">
                  {e.submissionUrl && <a href={e.submissionUrl} target="_blank" rel="noreferrer nofollow" className="inline-flex items-center gap-1 text-accent hover:underline"><ExternalLink size={12} />{t('campus.entries.link')}</a>}
                  {e.hasFile && <a href={`/api/v1/org-entries/${e.id}/file`} className="inline-flex items-center gap-1 text-accent hover:underline"><FileDown size={12} />{t('campus.entries.file')}</a>}
                </p>
              )}
              {e.note && <p className="text-xs text-muted">{t('campus.entries.noteValue', { note: e.note })}</p>}
              <EntryDecision id={e.id} status={e.status} score={e.score} rank={e.rank} note={e.note} competition={competition} />
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
