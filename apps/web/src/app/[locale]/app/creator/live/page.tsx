import { IntlScope } from '@/components/auth/scope';
import { StreamsHome } from '@/components/live/streams-home';
import type { StreamDetail } from '@/components/live/stream';
import { NoRole } from '@/components/seller/shared';
import { PageHeader } from '@/components/ui/primitives';
import { api } from '@/lib/api';
import { pageContext } from '@/lib/page';

type Community = { id: string; name: string; visibility: string; ownerId: string };

export default async function CreatorLivePage() {
  const { t, me, locale } = await pageContext();
  if (!me.permissions.includes('community.manage')) return <NoRole persona="create" />;
  const [streams, communities] = await Promise.all([
    api<Omit<StreamDetail, 'access' | 'onStage' | 'media'>[]>('/my/streams'),
    api<Community[]>('/my/communities'),
  ]);
  return (
    <>
      <PageHeader title={t('live.stream.title')} description={t('live.stream.body')} />
      <IntlScope ns={['live']}>
        <StreamsHome streams={streams} communities={communities.filter((c) => c.ownerId === me.id)} locale={locale} />
      </IntlScope>
    </>
  );
}
