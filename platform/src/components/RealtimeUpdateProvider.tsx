'use client';

import { ReactNode } from 'react';
import { UpdatesProvider } from '@/lib/updates-context';
import { DEFAULT_UPDATES_POLL_INTERVAL_MS } from '@/lib/updates-query-policy';

interface RealtimeUpdateProviderProps {
  children: ReactNode;
}

/**
 * Provides real-time update notifications for authenticated users.
 * Wraps the entire app to ensure consistent update state management.
 * Refreshes new content badges every five minutes while the tab is visible.
 */
export function RealtimeUpdateProvider({ children }: RealtimeUpdateProviderProps) {
  return (
    <UpdatesProvider pollInterval={DEFAULT_UPDATES_POLL_INTERVAL_MS}>
      {children}
    </UpdatesProvider>
  );
}
