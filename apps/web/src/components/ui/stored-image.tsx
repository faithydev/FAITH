'use client';

import Image, { type ImageProps } from 'next/image';
import { type ReactNode, useState } from 'react';
import { Cover } from './cover';

/**
 * A stored file shown as an image. When the file cannot be loaded (deleted, or lost when storage
 * moved), the generated cover for `seed` takes its place, or `fallback` when one is given, so
 * people never see a broken-image icon.
 */
export function StoredImage({ seed, fallback, alt, ...p }: Omit<ImageProps, 'onError'> & { seed?: string; fallback?: ReactNode }) {
  const [failed, setFailed] = useState(false);
  if (failed) return fallback !== undefined ? <>{fallback}</> : <Cover seed={seed ?? String(p.src)} label={alt || undefined} />;
  return <Image {...p} alt={alt} onError={() => setFailed(true)} />;
}
