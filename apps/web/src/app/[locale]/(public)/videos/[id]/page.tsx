import { IntlScope } from '@/components/auth/scope';
import { OrgLogo, VideoTile } from '@/components/campus/cards';
import { VideoPlayer } from '@/components/campus/videos';
import { EmptyState, LinkButton } from '@/components/ui/primitives';
import { VideoComments } from '@/components/video/comments';
import { Link } from '@/i18n/navigation';
import { api, getMe } from '@/lib/api';
import type { VideoCard } from '@/lib/campus';
import { ApiError } from '@/lib/errors';
import { date, fileUrl, numberCompact } from '@/lib/format';
import { getLocale, getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { Eye, Lock } from 'lucide-react';

type Full = VideoCard & {
  description: string; status: string; visibility: string; mine: boolean;
  owner: { profile: { displayName: string; username: string; avatarKey: string | null } | null };
  org: { name: string; slug: string; logoKey: string | null } | null;
  more: (VideoCard & { owner: { profile: { displayName: string } | null }; org: { name: string } | null })[];
};

async function load(id: string): Promise<Full | 'members' | null> {
  try {
    return await api<Full>(`/videos/${encodeURIComponent(id)}`);
  } catch (err) {
    if (err instanceof ApiError && err.code === 'MEMBERS_ONLY') return 'members';
    if (err instanceof ApiError && (err.status === 404 || err.status === 403)) return null;
    throw err;
  }
}

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const v = await load(id).catch(() => null);
  return typeof v === 'object' && v ? { title: v.title, description: v.description.slice(0, 160) } : {};
}

/** Watching a video. Members-only videos open for the organization's own people. */
export default async function WatchVideo({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [t, locale, me, v] = await Promise.all([getTranslations(), getLocale(), getMe(), load(id)]);
  if (!v) notFound();
  if (v === 'members') {
    return (
      <div className="mx-auto max-w-2xl px-4 py-16">
        <EmptyState
          icon={<Lock size={20} />} title={t('campus.membersOnlyTitle')} description={t('campus.membersOnlyBody')}
          action={me ? <LinkButton href="/app/campus">{t('campus.title')}</LinkButton> : <LinkButton href={`/login?next=/videos/${id}`}>{t('nav.login')}</LinkButton>}
        />
      </div>
    );
  }
  const channel = v.org ? { name: v.org.name, href: `/orgs/${v.org.slug}`, logo: v.org.logoKey } : { name: v.owner.profile?.displayName ?? '', href: `/creators/${v.owner.profile?.username ?? ''}`, logo: v.owner.profile?.avatarKey ?? null };
  return (
    <div className="mx-auto grid max-w-[92rem] gap-8 px-4 py-8 sm:px-6 lg:grid-cols-[1fr_22rem] lg:px-8">
      <div className="min-w-0">
        <VideoPlayer id={v.id} poster={v.thumbKey ? fileUrl(v.thumbKey) : undefined} />
        <h1 className="mt-4 text-2xl font-semibold">{v.title}</h1>
        <div className="mt-3 flex flex-wrap items-center gap-3 text-sm">
          <Link href={channel.href} className="flex items-center gap-2 font-medium hover:text-neon">
            <OrgLogo name={channel.name} logoKey={channel.logo} size={36} className="rounded-full" />{channel.name}
          </Link>
          <span className="flex items-center gap-1.5 text-muted"><Eye size={14} />{t('campus.views', { n: numberCompact(v.views, locale) })} · {date(v.createdAt, locale)}</span>
          {v.visibility !== 'PUBLIC' && <span className="rounded-md border border-line px-2 py-0.5 text-xs">{t(`campus.videos.vis.${v.visibility}`)}</span>}
          {v.mine && <LinkButton href="/app/videos" variant="ghost" size="sm" className="ms-auto">{t('campus.editVideo')}</LinkButton>}
        </div>
        {v.description && <p className="card mt-4 p-4 text-sm leading-relaxed whitespace-pre-wrap">{v.description}</p>}
        <IntlScope ns={['videoComments', 'badges']}>
          <VideoComments videoId={v.id} me={me ? { name: me.profile?.displayName ?? '' } : null} loginHref={`/login?next=${encodeURIComponent(`/videos/${v.id}#comments`)}`} />
        </IntlScope>
      </div>
      <aside className="space-y-4">
        <p className="eyebrow">{t('campus.moreVideos')}</p>
        {v.more.length === 0 ? <p className="text-sm text-muted">{t('campus.noMore')}</p> : v.more.map((m) => <VideoTile key={m.id} video={m} sub={m.org?.name ?? m.owner.profile?.displayName} />)}
      </aside>
    </div>
  );
}
