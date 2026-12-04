import { OrgLogo, PostTile, VideoTile } from '@/components/campus/cards';
import { JoinForm } from '@/components/campus/org';
import { Badge, Card, EmptyState, LinkButton, PageHeader, SectionTitle, StatusBadge } from '@/components/ui/primitives';
import { Link } from '@/i18n/navigation';
import { api } from '@/lib/api';
import { ORG_EDITORS, ORG_MANAGERS, type OrgBrandRow, type PostCard, type VideoCard } from '@/lib/campus';
import { pageContext } from '@/lib/page';
import { BookOpen, Building2, CheckCircle2, GraduationCap, Settings, ShieldAlert, Users } from 'lucide-react';

type Course = { id: string; slug: string; title: string; summary: string | null; membersFree: boolean; teacher: string; lessons: number; done: number; completed: boolean; enrolled: boolean };
type Campus = {
  org: OrgBrandRow & { joinCode: string | null }; role: string;
  member: { studentNumber: string | null; department: string | null; group: string | null; title: string | null };
  news: PostCard[]; events: PostCard[]; competitions: PostCard[]; videos: VideoCard[]; courses: Course[];
};
type Entry = { id: string; status: string; score: number | null; rank: number | null; createdAt: string; post: PostCard };

export async function generateMetadata() {
  const { t } = await pageContext();
  return { title: t('campus.title') };
}

/**
 * The campus: each university or learning centre the person belongs to, with its courses, events,
 * competitions, news and videos. Someone with none can join with a code or register their own.
 */
export default async function CampusHome() {
  const { t, d, status } = await pageContext();
  const home = await api<{ campuses: Campus[]; entries: Entry[] }>('/campus/home');

  return (
    <>
      <PageHeader title={t('campus.title')} description={t('campus.body')} actions={<LinkButton href="/app/campus/register" variant="secondary" size="sm"><Building2 size={15} />{t('campus.register')}</LinkButton>} />

      {home.campuses.length === 0 && (
        <div className="grid gap-4 md:grid-cols-2">
          <Card className="space-y-3 p-5">
            <GraduationCap className="text-neon" size={22} />
            <h2 className="font-sans text-base font-semibold">{t('campus.studentTitle')}</h2>
            <p className="text-sm text-muted">{t('campus.studentBody')}</p>
            <JoinForm />
          </Card>
          <Card className="space-y-3 p-5">
            <Building2 className="text-neon" size={22} />
            <h2 className="font-sans text-base font-semibold">{t('campus.orgTitle')}</h2>
            <p className="text-sm text-muted">{t('campus.orgBody')}</p>
            <ol className="list-decimal space-y-1 ps-5 text-sm text-muted">
              <li>{t('campus.step1')}</li><li>{t('campus.step2')}</li><li>{t('campus.step3')}</li><li>{t('campus.step4')}</li>
            </ol>
            <LinkButton href="/app/campus/register" arrow>{t('campus.register')}</LinkButton>
          </Card>
        </div>
      )}

      {home.campuses.map((c) => {
        const manager = ORG_MANAGERS.includes(c.role);
        const editor = ORG_EDITORS.includes(c.role);
        const verified = c.org.status === 'VERIFIED';
        const info = [c.member.title, c.member.department, c.member.group, c.member.studentNumber].filter(Boolean).join(' · ');
        return (
          <section key={c.org.id} className="mb-12 space-y-6" data-testid="campus">
            <Card className="flex flex-wrap items-center gap-4 p-5">
              <OrgLogo name={c.org.name} logoKey={c.org.logoKey} size={56} />
              <div className="min-w-0 flex-1">
                <h2 className="flex items-center gap-2 font-sans text-xl font-semibold">
                  <span className="truncate">{c.org.name}</span>
                  {verified ? <Badge tone="positive">{t('campus.verified')}</Badge> : <StatusBadge status={c.org.status} label={status(c.org.status)} />}
                </h2>
                <p className="mt-0.5 text-sm text-muted">{t(`campus.org.roles.${c.role}`)}{info && ` · ${info}`}</p>
              </div>
              <div className="flex flex-wrap gap-2">
                {verified && <LinkButton href={`/orgs/${c.org.slug}`} variant="ghost" size="sm">{t('campus.publicPage')}</LinkButton>}
                {editor && <LinkButton href={`/app/campus/org/${c.org.id}/posts`} variant="secondary" size="sm">{t('campus.manageNews')}</LinkButton>}
                {editor && <LinkButton href={`/app/campus/org/${c.org.id}/people`} variant="secondary" size="sm"><Users size={14} />{t('campus.peopleTitle')}</LinkButton>}
                {manager && <LinkButton href={`/app/campus/org/${c.org.id}`} size="sm"><Settings size={14} />{t('campus.manage')}</LinkButton>}
              </div>
            </Card>

            {!verified && (
              <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-warning/40 p-4 text-sm">
                <ShieldAlert size={18} className="text-warning" />
                <span className="flex-1">{c.org.status === 'PENDING' ? t('campus.pendingNote') : t('campus.unverifiedNote')}</span>
                {manager && c.org.status !== 'PENDING' && <LinkButton href={`/app/campus/org/${c.org.id}/verify`} size="sm">{t('campus.verifyNow')}</LinkButton>}
              </div>
            )}

            {verified && (
              <>
                <div>
                  <SectionTitle title={t('campus.courses')} action={editor ? <Link href="/app/creator/courses" className="text-sm text-muted hover:text-ink">{t('campus.teach')}</Link> : undefined} />
                  {c.courses.length === 0 ? <EmptyState title={t('campus.noCourses')} icon={<BookOpen size={20} />} /> : (
                    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                      {c.courses.map((x) => (
                        <Link key={x.id} href={`/courses/${x.slug}`} className="card hover-depth flex flex-col gap-1.5 p-4">
                          <span className="flex items-center gap-1.5">
                            {x.membersFree && <Badge tone="positive">{t('campus.freeForMembers')}</Badge>}
                            {x.completed && <Badge tone="accent"><CheckCircle2 size={12} />{t('campus.completed')}</Badge>}
                          </span>
                          <span className="font-medium">{x.title}</span>
                          <span className="text-xs text-muted">{x.teacher}</span>
                          {x.enrolled && x.lessons > 0 && (
                            <span className="mt-auto pt-2">
                              <span className="block h-1.5 overflow-hidden rounded-full bg-surface-2"><span className="block h-full bg-neon" style={{ width: `${Math.round((x.done / x.lessons) * 100)}%` }} /></span>
                              <span className="mt-1 block text-[0.7rem] text-subtle">{t('campus.progress', { done: x.done, total: x.lessons })}</span>
                            </span>
                          )}
                        </Link>
                      ))}
                    </div>
                  )}
                </div>
                {c.events.length > 0 && (
                  <div>
                    <SectionTitle title={t('campus.events')} />
                    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{c.events.map((p) => <PostTile key={p.id} post={p} />)}</div>
                  </div>
                )}
                {c.competitions.length > 0 && (
                  <div>
                    <SectionTitle title={t('campus.competitions')} />
                    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{c.competitions.map((p) => <PostTile key={p.id} post={p} />)}</div>
                  </div>
                )}
                {c.news.length > 0 && (
                  <div>
                    <SectionTitle title={t('campus.news')} />
                    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{c.news.map((p) => <PostTile key={p.id} post={p} />)}</div>
                  </div>
                )}
                {c.videos.length > 0 && (
                  <div>
                    <SectionTitle title={t('campus.videosSection')} />
                    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{c.videos.map((v) => <VideoTile key={v.id} video={v} />)}</div>
                  </div>
                )}
              </>
            )}
          </section>
        );
      })}

      {home.campuses.length > 0 && (
        <Card className="mb-10 space-y-3 p-5">
          <h2 className="font-sans text-base font-semibold">{t('campus.joinAnother')}</h2>
          <JoinForm />
        </Card>
      )}

      {home.entries.length > 0 && (
        <section>
          <SectionTitle title={t('campus.myEntries')} />
          <ul className="card divide-y divide-line">
            {home.entries.map((e) => (
              <li key={e.id} className="flex flex-wrap items-center gap-3 p-3.5 text-sm">
                <Link href={`/news/${e.post.slug}`} className="min-w-0 flex-1 truncate font-medium hover:text-neon">{e.post.title}</Link>
                <span className="text-xs text-muted">{e.post.org.name} · {d(e.createdAt)}</span>
                {e.rank && <Badge tone="warning">#{e.rank}</Badge>}
                <StatusBadge status={e.status} label={t(`campus.entries.statuses.${e.status}`)} />
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
