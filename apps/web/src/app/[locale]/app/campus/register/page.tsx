import { OrgBrandForm } from '@/components/campus/org';
import { Breadcrumbs, Card, PageHeader } from '@/components/ui/primitives';
import { pageContext } from '@/lib/page';
import { FileCheck2, PenLine, Rocket, ShieldCheck } from 'lucide-react';

export async function generateMetadata() {
  const { t } = await pageContext();
  return { title: t('campus.registerTitle') };
}

/** Registering an organization: its details first, then its documents for FAITH to check. */
export default async function RegisterOrganization() {
  const { t } = await pageContext();
  const steps = [
    { icon: PenLine, title: t('campus.step1'), body: t('campus.step1Body') },
    { icon: FileCheck2, title: t('campus.step2'), body: t('campus.step2Body') },
    { icon: ShieldCheck, title: t('campus.step3'), body: t('campus.step3Body') },
    { icon: Rocket, title: t('campus.step4'), body: t('campus.step4Body') },
  ];
  return (
    <>
      <Breadcrumbs label={t('campus.title')} items={[{ label: t('campus.title'), href: '/app/campus' }, { label: t('campus.registerTitle') }]} />
      <PageHeader title={t('campus.registerTitle')} description={t('campus.registerBody')} />
      <ol className="mb-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {steps.map((s, i) => (
          <li key={s.title} className="card p-4">
            <s.icon size={18} className="text-neon" />
            <p className="mt-2 text-sm font-semibold"><span className="me-1.5 text-subtle tabular-nums">{i + 1}.</span>{s.title}</p>
            <p className="mt-1 text-xs text-muted">{s.body}</p>
          </li>
        ))}
      </ol>
      <Card className="p-5 sm:p-6">
        <OrgBrandForm create />
      </Card>
    </>
  );
}
