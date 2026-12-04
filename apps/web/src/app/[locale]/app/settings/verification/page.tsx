import { VerificationHistory, type MyVerification } from '@/components/campus/requests';
import { VerificationForm } from '@/components/campus/verification-form';
import { Breadcrumbs, Card, PageHeader, SectionTitle } from '@/components/ui/primitives';
import { api } from '@/lib/api';
import { pageContext } from '@/lib/page';
import { ShieldCheck } from 'lucide-react';

export async function generateMetadata() {
  const { t } = await pageContext();
  return { title: t('campus.identity.title') };
}

/**
 * Proving who a person is: a passport or ID card and a selfie holding it. Withdrawing earnings
 * needs it; the documents stay private and only FAITH's reviewers open them, on the record.
 */
export default async function IdentityVerification() {
  const { t, me } = await pageContext();
  const mine = await api<MyVerification[]>('/verifications');
  const identity = mine.filter((r) => r.kind === 'IDENTITY');
  const approved = identity.some((r) => r.status === 'APPROVED');
  const pending = identity.some((r) => r.status === 'PENDING');
  return (
    <>
      <Breadcrumbs label={t('nav.settings')} items={[{ label: t('nav.settings'), href: '/app/settings' }, { label: t('campus.identity.title') }]} />
      <PageHeader title={t('campus.identity.title')} description={t('campus.identity.body')} />
      {approved && <p className="mb-6 flex items-center gap-2 rounded-2xl border border-positive/40 p-4 text-sm"><ShieldCheck size={18} className="text-positive" />{t('campus.identity.approved')}</p>}
      {!approved && pending && <p className="mb-6 rounded-2xl border border-warning/40 p-4 text-sm">{t('campus.identity.pending')}</p>}
      {!approved && !pending && (
        <Card className="mb-8 p-5 sm:p-6">
          <VerificationForm mode="IDENTITY" defaults={{ fullName: me.profile?.displayName ?? '' }} />
        </Card>
      )}
      {identity.length > 0 && (
        <section>
          <SectionTitle title={t('campus.verify.history')} />
          <VerificationHistory rows={identity} />
        </section>
      )}
    </>
  );
}
