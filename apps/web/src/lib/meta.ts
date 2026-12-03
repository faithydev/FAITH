import type { Metadata } from 'next';
import { publicApi } from './api';

/**
 * Title and description for a public page about one record, so a shared link (Telegram, search
 * results, a browser tab) names what it points to. A missing or private record keeps the site's
 * own title. It reads the public view through the data cache, as the pages themselves do.
 */
export async function recordMetadata<T>(path: string, pick: (r: T) => { title?: string | null; description?: string | null }): Promise<Metadata> {
  const record = await publicApi<T>(path, 30).catch(() => null);
  if (!record) return {};
  const { title, description } = pick(record);
  const text = description?.replace(/\s+/g, ' ').trim();
  const desc = text ? (text.length > 200 ? `${text.slice(0, 197)}…` : text) : undefined;
  return {
    ...(title ? { title } : {}),
    ...(desc ? { description: desc } : {}),
    openGraph: { ...(title ? { title } : {}), ...(desc ? { description: desc } : {}), siteName: 'FAITH', type: 'website' },
  };
}
