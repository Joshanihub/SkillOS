'use client';

import { ReactNode } from 'react';
import { UpdatesProvider } from '@/lib/updates-context';

interface RealtimeUpdateProviderProps {
  children: ReactNode;
}

/**
 * Provides real-time update notifications for authenticated users.
 * Wraps the entire app to ensure consistent update state management.
 * Polls every 30 seconds for new content updates.
 */
export function RealtimeUpdateProvider({ children }: RealtimeUpdateProviderProps) {
  return (
    <UpdatesProvider pollInterval={30000}>
      {children}
    </UpdatesProvider>
  );
}