import { RegisterForm } from '@/components/auth/forms';
import { redirect } from '@/i18n/navigation';
import { getMe, getMeta, tryPublicApi } from '@/lib/api';
import { getLocale, getTranslations } from 'next-intl/server';

export async function generateMetadata() {
  const t = await getTranslations();
  return { title: t('auth.registerTitle') };
}

export default async function RegisterPage() {
  const [t, locale, providers, meta, me] = await Promise.all([
    getTranslations(), getLocale(), tryPublicApi<{ google: boolean; apple: boolean }>('/auth/providers', 60), getMeta(), getMe().catch(() => null),
  ]);
  if (me) return redirect({ href: '/app', locale });
  return (
    <>
      <h1 className="font-display text-[1.7rem] leading-tight font-semibold tracking-tight">{t('auth.registerTitle')}</h1>
      <p className="mt-1.5 mb-6 text-sm text-white/55">{t('auth.registerBody')}</p>
      <RegisterForm oauth={providers ?? { google: false }} demo={!!meta?.publicDemo} />
    </>
  );
}
