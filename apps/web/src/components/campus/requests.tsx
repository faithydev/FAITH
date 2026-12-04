import { StatusBadge } from '@/components/ui/primitives';
import { getLocale, getTranslations } from 'next-intl/server';
import { date } from '@/lib/format';

export type MyVerification = {
  id: string; kind: string; status: string; decisionNote: string | null; decidedAt: string | null; createdAt: string;
  org: { id: string; name: string; slug: string } | null; documents: { id: string; kind: string; fileName: string; createdAt: string }[];
};

/** A person's verification requests: what was sent, and FAITH's answer with its reason. */
export async function VerificationHistory({ rows }: { rows: MyVerification[] }) {
  const [t, locale] = await Promise.all([getTranslations(), getLocale()]);
  if (!rows.length) return null;
  return (
    <ul className="card divide-y divide-line">
      {rows.map((r) => (
        <li key={r.id} className="space-y-1.5 p-4 text-sm">
          <p className="flex flex-wrap items-center gap-2">
            <span className="font-medium">{t(`campus.verify.requestKinds.${r.kind}`)}{r.org ? ` · ${r.org.name}` : ''}</span>
            <StatusBadge status={r.status} label={t(`campus.verify.statuses.${r.status}`)} />
            <span className="ms-auto text-xs text-muted">{date(r.createdAt, locale)}</span>
          </p>
          {r.decisionNote && <p className="text-muted">{t('campus.verify.reviewerNote', { note: r.decisionNote })}</p>}
          <p className="flex flex-wrap gap-2 text-xs">
            {r.documents.map((doc) => (
              <a key={doc.id} href={`/api/v1/verifications/documents/${doc.id}/file`} target="_blank" rel="noreferrer" className="rounded-md border border-line px-2 py-0.5 hover:border-accent">
                {t(`campus.verify.kinds.${doc.kind}`)} · {doc.fileName}
              </a>
            ))}
          </p>
        </li>
      ))}
    </ul>
  );
}
