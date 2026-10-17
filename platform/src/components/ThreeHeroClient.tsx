'use client';

import dynamic from 'next/dynamic';
import { useState, useEffect } from 'react';

/**
 * Optimization (Batch 1 Fix 1): Code-split Three.js (4.69 MB) — only load on home page, not in main bundle.
 * Saves 4 GB over 16 days by preventing Three.js from being included in the shared chunk.
 * 
 * Client component wrapper required for ssr: false in Next.js App Router.
 */
const ThreeHeroDynamic = dynamic(
  () => import('@/components/ThreeHero').then(mod => ({ default: mod.ThreeHero })),
  {
    ssr: false,
    loading: () => (
      <div
        aria-hidden="true"
        style={{ position: "absolute", inset: 0, zIndex: 0, pointerEvents: "none" }}
      />
    ),
  }
);

export function ThreeHeroClient() {
  const [loadError, setLoadError] = useState<Error | null>(null);

  useEffect(() => {
    // Monitor for chunk load failures — these bypass React error boundaries
    const handleError = (event: ErrorEvent) => {
      if (event.message?.includes('ThreeHero') || event.filename?.includes('ThreeHero')) {
        console.error('[ThreeHeroClient] Chunk load failed:', event.message);
        setLoadError(new Error('Failed to load 3D visualization'));
      }
    };

    window.addEventListener('error', handleError);
    return () => window.removeEventListener('error', handleError);
  }, []);

  if (loadError) {
    // Graceful fallback: render the same empty space but log the error
    console.warn('[ThreeHeroClient] 3D visualization unavailable:', loadError);
    return (
      <div
        aria-hidden="true"
        style={{ position: "absolute", inset: 0, zIndex: 0, pointerEvents: "none" }}
      />
    );
  }

  return <ThreeHeroDynamic />;
}
