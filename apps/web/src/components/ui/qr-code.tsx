'use client';

import { useMemo } from 'react';
import { encode } from 'uqr';

/**
 * A QR code drawn as one SVG path: black on white, so every phone camera reads it whatever the
 * page's theme, and the same on the server and in the browser (no canvas, no network).
 */
export function QrCode({ value, label, size = 168, testId }: { value: string; label: string; size?: number; testId?: string }) {
  const { n, d } = useMemo(() => {
    const qr = encode(value, { ecc: 'M', border: 2 });
    let path = '';
    for (let row = 0; row < qr.size; row++) {
      for (let col = 0; col < qr.size; col++) if (qr.data[row]![col]) path += `M${col} ${row}h1v1h-1z`;
    }
    return { n: qr.size, d: path };
  }, [value]);
  return (
    <svg
      viewBox={`0 0 ${n} ${n}`} width={size} height={size} role="img" aria-label={label} shapeRendering="crispEdges"
      className="shrink-0 rounded-xl bg-white" data-testid={testId}
    >
      <path d={d} fill="#000" />
    </svg>
  );
}
