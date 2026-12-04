import { SupportConsole } from '@/components/support/console';
import { PageHeader } from '@/components/ui/primitives';
import { pageContext } from '@/lib/page';
import { notFound } from 'next/navigation';

/** The team's live chat: the assistant's handoffs land here, and a dispatcher shares them out. */
export default async function SupportChats({ searchParams }: { searchParams: Promise<{ chat?: string }> }) {
  const sp = await searchParams;
  const { t, me } = await pageContext();
  if (!me.permissions.includes('admin.support.chat')) notFound();
  return (
    <>
      <PageHeader title={t('admin.nav.chats')} description={t('admin.chats.body')} />
      <SupportConsole me={me.id} dispatcher={me.permissions.includes('admin.support.dispatch')} initialChat={/^[a-z0-9]{10,40}$/.test(sp.chat ?? '') ? sp.chat : undefined} />
    </>
  );
}
