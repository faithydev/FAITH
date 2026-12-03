import { ResetForm } from '@/components/auth/forms';
import { getTranslations } from 'next-intl/server';

export async function generateMetadata() {
  const t = await getTranslations();
  return { title: t('auth.resetTitle') };
}

export default async function ResetPasswordPage({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const [t, { token }] = await Promise.all([getTranslations(), searchParams]);
  return (
    <>
      <h1 className="mb-6 font-display text-[1.7rem] leading-tight font-semibold tracking-tight">{t('auth.resetTitle')}</h1>
      <ResetForm token={token} />
    </>
  );
}
