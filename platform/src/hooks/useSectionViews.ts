import { useQuery } from '@tanstack/react-query';

interface SectionView {
  section: string;
  lastViewedAt: string;
}

/**
 * Centralized hook for fetching user section views.
 * 
 * Optimization (Batch 2): 
 * - Automatic request deduplication across components
 * - 30s cache ensures multiple components on same page share one fetch
 * - Part of network optimization reducing redundant /api/user/section-views calls
 * 
 * Usage:
 * ```tsx
 * const { data: sectionViews, isLoading } = useSectionViews();
 * ```
 * 
 * All components importing this hook automatically share the same cached data.
 */
export function useSectionViews() {
  return useQuery({
    queryKey: ['user', 'section-views'],
    queryFn: async () => {
      const res = await fetch('/api/user/section-views');
      if (!res.ok) {
        throw new Error('Failed to fetch section views');
      }
      const data = await res.json();
      return data.sectionViews as SectionView[];
    },
    staleTime: 30 * 1000, // 30 seconds
    gcTime: 5 * 60 * 1000, // 5 minutes
    refetchOnWindowFocus: false,
    retry: 1,
  });
}
