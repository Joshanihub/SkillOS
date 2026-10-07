'use client';

import { useSectionViewTracker } from '@/hooks/useSectionViewTracker';

interface ConnectorsClientWrapperProps {
  children: React.ReactNode;
  lastViewedAt: string | null;
}

/**
 * Client wrapper for connectors page that tracks section views.
 * Automatically marks the connectors section as viewed after 3 seconds.
 */
export function ConnectorsClientWrapper({ children, lastViewedAt }: ConnectorsClientWrapperProps) {
  useSectionViewTracker('connectors');
  return <>{children}</>;
}
