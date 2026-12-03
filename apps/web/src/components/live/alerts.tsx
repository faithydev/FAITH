'use client';

import { toast } from '@/components/ui/client';
import { usePathname, useRouter } from '@/i18n/navigation';
import { useTopic } from '@/lib/realtime';
import { useEffect, useRef } from 'react';

/** What the Windows app adds to its own window: whether it is in front, a taskbar flash, a way back from the tray. */
type DesktopBridge = { foreground?: () => boolean; attention: () => void; show: () => void };
declare global {
  interface Window { faithDesktop?: DesktopBridge }
}

type Nudge = { conversationId: string; from?: string | null; preview?: string | null };

/**
 * Tells a signed-in person about a new direct message wherever they are: a note on the page while
 * they use FAITH, a system notification while the window is in the background (the Windows app also
 * flashes its taskbar button). The conversation that is open on screen needs neither.
 */
export function MessageAlerts({ meId, callLabel }: { meId: string; callLabel: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const here = useRef(pathname);
  useEffect(() => {
    here.current = pathname;
  }, [pathname]);

  useTopic(`user:${meId}`, (type, data) => {
    if (type !== 'dm.notify') return;
    const d = data as Nudge;
    const href = `/app/messages/${d.conversationId}`;
    // The Windows app knows best whether its window is in front (it may sit hidden in the tray).
    const desktop = window.faithDesktop;
    const watching = desktop?.foreground ? desktop.foreground() : document.visibilityState === 'visible' && document.hasFocus();
    if (watching && here.current === href) return;
    const from = d.from || 'FAITH';
    const body = d.preview?.startsWith('[[call:') ? callLabel : (d.preview ?? '');
    const open = () => router.push(href);
    const note = body ? `${from}: ${body}` : from;
    if (watching) {
      toast.info(note, open);
      return;
    }
    desktop?.attention();
    if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
      const n = new Notification(from, { body, tag: d.conversationId, icon: '/icons/icon-192.png' });
      n.onclick = () => {
        desktop?.show();
        window.focus();
        open();
        n.close();
      };
    } else {
      toast.info(note, open);
    }
  });
  return null;
}
