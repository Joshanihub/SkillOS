'use client';

import { useSectionViewTracker } from '@/hooks/useSectionViewTracker';

interface ChangelogClientWrapperProps {
  children: React.ReactNode;
  lastViewedAt: string | null;
}

/**
 * Client wrapper for changelog page that tracks section views.
 * Automatically marks the changelog section as viewed after 3 seconds.
 */
export function ChangelogClientWrapper({ children, lastViewedAt }: ChangelogClientWrapperProps) {
  useSectionViewTracker('changelog');
  return <>{children}</>;
}
