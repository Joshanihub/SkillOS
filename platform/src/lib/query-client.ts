import { QueryClient } from '@tanstack/react-query';

/**
 * Centralized TanStack Query client configuration.
 * 
 * Optimizations:
 * - 30s staleTime: Data considered fresh for 30 seconds
 * - 5min gcTime: Cache retained 5 minutes after component unmounts
 * - No refetch on window focus: Prevents API spam when switching tabs
 * - Single retry: Fail fast rather than hammering failing endpoints
 * 
 * Part of Batch 2 network optimization (6% additional reduction).
 */
export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30 * 1000, // 30 seconds - data considered fresh
      gcTime: 5 * 60 * 1000, // 5 minutes - cache garbage collection time (formerly cacheTime)
      refetchOnWindowFocus: false, // Don't refetch when user switches back to tab
      refetchOnReconnect: false, // Don't refetch on network reconnection
      retry: 1, // Only retry once on failure
    },
  },
});
