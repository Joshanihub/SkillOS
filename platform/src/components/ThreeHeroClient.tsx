'use client';

import dynamic from 'next/dynamic';

/**
 * Optimization (Batch 1 Fix 1): Code-split Three.js (4.69 MB) — only load on home page, not in main bundle.
 * Saves 4 GB over 16 days by preventing Three.js from being included in the shared chunk.
 * 
 * Client component wrapper required for ssr: false in Next.js App Router.
 */
export const ThreeHeroClient = dynamic(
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
