'use client';

import { createContext, useContext, ReactNode, useCallback, useEffect, useRef } from 'react';
import { useSession } from 'next-auth/react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  DEFAULT_UPDATES_POLL_INTERVAL_MS,
  getUpdatesQueryKey,
  getUpdatesQueryPolicy,
} from './updates-query-policy';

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
 * 
 * TanStack Query shares update counts across consumers. The query is scoped by
 * user, does not refetch on focus, pauses in the background, and does not retry
 * unavailable requests. Sign-out and account switches clear the prior cache.
 */
export function UpdatesProvider({
  children,
  pollInterval = DEFAULT_UPDATES_POLL_INTERVAL_MS,
}: UpdatesProviderProps) {
  const { data: session, status } = useSession();
  const queryClient = useQueryClient();
  const userId = session?.user?.id;
  const previousUserId = useRef<string | undefined>(userId);

  useEffect(() => {
    if (userId) {
      if (previousUserId.current && previousUserId.current !== userId) {
        queryClient.removeQueries({
          queryKey: ['user', previousUserId.current],
        });
      }
      previousUserId.current = userId;
      return;
    }

    if (status === 'unauthenticated' && previousUserId.current) {
      queryClient.removeQueries({
        queryKey: ['user', previousUserId.current],
      });
      previousUserId.current = undefined;
    }
  }, [queryClient, status, userId]);

  // Replace manual fetch + useState + useEffect with TanStack Query useQuery hook
  const {
    data,
    dataUpdatedAt,
    isLoading: loading,
    error: queryError,
    refetch,
  } = useQuery({
    queryKey: userId ? getUpdatesQueryKey(userId) : ['user', 'anonymous', 'new-content'],
    queryFn: async () => {
      const response = await fetch('/api/user/new-content', {
        method: 'GET',
        cache: 'no-cache',
      });
      if (!response.ok) {
        throw new Error(`Failed to fetch updates: ${response.statusText}`);
      }
      return response.json();
    },
    ...getUpdatesQueryPolicy(pollInterval),
    enabled: status === 'authenticated' && !!userId, // Only fetch when authenticated
  });

  const counts = data?.newContent || defaultCounts;
  const sectionViews = data?.sectionViews || [];
  const error = queryError instanceof Error ? queryError.message : null;
  const lastRefresh = dataUpdatedAt > 0 ? new Date(dataUpdatedAt) : null;

  const refreshCounts = useCallback(async () => {
    await refetch();
  }, [refetch]);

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

      // Optimistically update counts and immediately refresh
      if (userId) {
        queryClient.setQueryData(getUpdatesQueryKey(userId), (old: any) => {
          if (!old?.newContent) return old;
          const updatedCounts = { ...old.newContent };
          if (section === 'marketplace') {
            updatedCounts.marketplace = { skills: 0, connectors: 0, workflows: 0, total: 0 };
            updatedCounts.skills = 0;
            updatedCounts.connectors = 0;
            updatedCounts.workflows = 0;
          } else if (section in updatedCounts) {
            updatedCounts[section] = 0;
          }
          return {
            ...old,
            newContent: updatedCounts,
          };
        });

        await Promise.all([
          queryClient.invalidateQueries({ queryKey: getUpdatesQueryKey(userId), exact: true }),
          queryClient.invalidateQueries({ queryKey: ['user', userId, 'section-updates'] }),
        ]);
        await refetch();
      }
    } catch (err) {
      console.error('Failed to mark section as read:', err);
      throw err;
    }
  }, [queryClient, userId]);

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
 * Reads from UpdatesContext so each badge does not own an independent query.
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
