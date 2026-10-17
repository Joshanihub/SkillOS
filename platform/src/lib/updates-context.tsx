'use client';

import { createContext, useContext, useEffect, useState, useCallback, ReactNode } from 'react';
import { useSession } from 'next-auth/react';

export interface UpdateCounts {
  marketplace: {
    skills: number;
    connectors: number;
    workflows: number;
    total: number;
  };
  skills: number;
  connectors: number;
  mcpServers: number;
  workflows: number;
  changelog: number;
  knowledge: number;
  admin: number;
}

interface UpdatesContextType {
  counts: UpdateCounts;
  sectionViews: Array<{ section: string; lastViewedAt: string }>;
  loading: boolean;
  error: string | null;
  refreshCounts: () => Promise<void>;
  markSectionRead: (section: string) => Promise<void>;
  lastRefresh: Date | null;
}

const defaultCounts: UpdateCounts = {
  marketplace: { skills: 0, connectors: 0, workflows: 0, total: 0 },
  skills: 0,
  connectors: 0,
  mcpServers: 0,
  workflows: 0,
  changelog: 0,
  knowledge: 0,
  admin: 0,
};

const UpdatesContext = createContext<UpdatesContextType | undefined>(undefined);

interface UpdatesProviderProps {
  children: ReactNode;
  pollInterval?: number;
}

/**
 * Provides unified update state management with real-time polling.
 * Automatically refreshes every pollInterval milliseconds (default 30 seconds).
 * All components should use this context for consistent update counts.
 */
export function UpdatesProvider({ children, pollInterval = 30000 }: UpdatesProviderProps) {
  const [counts, setCounts] = useState<UpdateCounts>(defaultCounts);
  const [sectionViews, setSectionViews] = useState<Array<{ section: string; lastViewedAt: string }>>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [lastRefresh, setLastRefresh] = useState<Date | null>(null);
  const { data: session, status } = useSession();

  const refreshCounts = useCallback(async () => {
    // Optimization (Batch 1 Fix 3): Skip API calls when unauthenticated to prevent 401s.
    // Saves 4 MB over 16 days by avoiding unnecessary requests from logged-out users.
    if (status === 'loading') {
      // Session still initializing — wait
      return;
    }
    if (status === 'unauthenticated' || !session?.user?.id) {
      // User not logged in — clear counts and skip fetch
      setCounts(defaultCounts);
      setSectionViews([]);
      setLoading(false);
      return;
    }

    try {
      setError(null);
      const response = await fetch('/api/user/new-content', {
        method: 'GET',
        cache: 'no-cache',
      });

      if (!response.ok) {
        throw new Error(`Failed to fetch updates: ${response.statusText}`);
      }

      const data = await response.json();
      setCounts(data.newContent);
      setSectionViews(data.sectionViews || []);
      setLastRefresh(new Date());
    } catch (err) {
      console.error('Failed to refresh update counts:', err);
      setError(err instanceof Error ? err.message : 'Unknown error');
    } finally {
      setLoading(false);
    }
  }, [session, status]);

  const markSectionRead = useCallback(async (section: string) => {
    try {
      const response = await fetch('/api/user/mark-viewed', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ section }),
      });

      if (!response.ok) {
        throw new Error(`Failed to mark section as read: ${response.statusText}`);
      }

      // Refresh counts after marking as read to get updated state
      await refreshCounts();
    } catch (err) {
      console.error('Failed to mark section as read:', err);
      throw err;
    }
  }, [refreshCounts]);

  // Initial load and re-fetch when session becomes authenticated
  useEffect(() => {
    // Only fetch when authenticated, skip during loading and when unauthenticated
    if (status === 'authenticated' && session?.user?.id) {
      refreshCounts();
    }
  }, [refreshCounts, status, session?.user?.id]);

  // Set up polling
  useEffect(() => {
    if (pollInterval <= 0) return;

    const interval = setInterval(() => {
      refreshCounts();
    }, pollInterval);

    return () => clearInterval(interval);
  }, [refreshCounts, pollInterval]);

  // Refresh when page becomes visible (user switches back to tab)
  useEffect(() => {
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        refreshCounts();
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => document.removeEventListener('visibilitychange', handleVisibilityChange);
  }, [refreshCounts]);

  return (
    <UpdatesContext.Provider
      value={{
        counts,
        sectionViews,
        loading,
        error,
        refreshCounts,
        markSectionRead,
        lastRefresh,
      }}
    >
      {children}
    </UpdatesContext.Provider>
  );
}

/**
 * Hook to access update counts and refresh functionality.
 * Must be used within UpdatesProvider.
 */
export function useUpdates() {
  const context = useContext(UpdatesContext);
  if (!context) {
    throw new Error('useUpdates must be used within an UpdatesProvider');
  }
  return context;
}

/**
 * Hook to get update count for a specific section.
 * Returns 0 if section doesn't exist.
 */
export function useSectionCount(section: string): number {
  const { counts } = useUpdates();

  switch (section) {
    case 'marketplace':
      return counts.marketplace.total;
    case 'marketplace-skills':
      return counts.marketplace.skills;
    case 'marketplace-connectors':
      return counts.marketplace.connectors;
    case 'marketplace-workflows':
      return counts.marketplace.workflows;
    case 'skills':
      return counts.skills;
    case 'connectors':
      return counts.connectors;
    case 'mcp-servers':
      return counts.mcpServers;
    case 'workflows':
      return counts.workflows;
    case 'changelog':
      return counts.changelog;
    case 'knowledge':
      return counts.knowledge;
    case 'admin':
      return counts.admin;
    default:
      return 0;
  }
}

/**
 * Hook to check if an item is new based on its creation date and section.
 * Returns true if item was created after the user's last view of the section.
 * Returns false during loading to prevent flash of "NEW" badges before data arrives.
 * Optimization (Batch 1 Fix 4): Read from UpdatesContext instead of fetching per badge.
 * Eliminates N+1 pattern, saves 60 MB over 16 days.
 */
export function useIsItemNew(itemCreatedAt: Date | string, section: string): boolean {
  const { sectionViews, loading } = useUpdates();

  // Don't show badges while loading to prevent flash when data arrives
  if (loading) {
    return false;
  }

  const itemDate = new Date(itemCreatedAt);
  const sectionView = sectionViews.find(v => v.section === section);

  if (!sectionView) {
    return true; // Never viewed this section — all items are new
  }

  const lastViewedAt = new Date(sectionView.lastViewedAt);
  return itemDate > lastViewedAt;
}