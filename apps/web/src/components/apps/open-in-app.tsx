'use client';

import { ExternalLink } from 'lucide-react';
import { useEffect, useState } from 'react';
import { buttonClass } from '@/components/ui/primitives';
// window.faithDesktop, the Windows app's bridge, is declared in components/live/alerts.tsx.

type Props = {
  /** The page to continue at, a path on this site (already checked on the server). */
  next: string;
  /** Where that page lives for this language, e.g. /ru/app/learn. */
  localizedNext: string;
  androidPackage: string;
  androidFallback: string;
  label: string;
  hint: string;
};

/**
 * "Open the FAITH app" on /open. Inside a Windows app older than 1.5 (which does not yet announce
 * itself to the site), it marks the browser as the app and goes straight on to the page instead.
 */
export function OpenInApp({ next, localizedNext, androidPackage, androidFallback, label, hint }: Props) {
  const [href, setHref] = useState<string | null>(null);

  useEffect(() => {
    if (window.faithDesktop) {
      document.cookie = `faith_app=desktop; path=/; max-age=31536000; samesite=lax${location.protocol === 'https:' ? '; secure' : ''}`;
      location.replace(localizedNext);
      return;
    }
    const path = encodeURIComponent(localizedNext);
    const ua = navigator.userAgent;
    // Android: an intent link opens the app, or the APK download when it is not installed.
    if (/Android/i.test(ua)) {
      setHref(`intent://open?path=${path}#Intent;scheme=faith;package=${androidPackage};S.browser_fallback_url=${encodeURIComponent(androidFallback)};end`);
    } else {
      setHref(`faith://open?path=${path}`);
    }
  }, [localizedNext, androidPackage, androidFallback]);

  return (
    <div>
      <a
        href={href ?? `faith://open?path=${encodeURIComponent(next)}`}
        className={buttonClass('primary', 'lg')}
        data-testid="open-in-app"
      >
        <ExternalLink aria-hidden className="size-4.5" />{label}
      </a>
      <p className="mt-2 text-sm text-subtle">{hint}</p>
    </div>
  );
}
