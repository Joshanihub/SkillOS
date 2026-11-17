'use client';

import { useEffect, useRef } from 'react';
import { useSession } from 'next-auth/react';
import { useQueryClient } from '@tanstack/react-query';
import { getUpdatesQueryKey } from '@/lib/updates-query-policy';

/**
 * Hook that marks a section as viewed after the user has dwelt on the page
 * for at least 1 second.
 *
 * Rules:
 *  - Dwell timing: only records the cursor if user remains on page for >= 1000ms.
 *    If user navigates away or unmounts before 1s, timer is cleared (never written on prefetch/bounce).
 *  - Refresh timing: immediately invalidates and refetches the updates query so
 *    the nav badge updates in real time upon viewing.
 *
 * @param section - Section name to mark as viewed
 */
export function useSectionViewTracker(section: string) {
  const { data: session, status } = useSession();
  const queryClient = useQueryClient();
  const hasTracked = useRef(false);

  useEffect(() => {
    if (hasTracked.current) return;
    if (status !== 'authenticated' || !session?.user?.id) return;

    const timer = setTimeout(() => {
      hasTracked.current = true;
      fetch('/api/user/section-views', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ section }),
      })
        .then((res) => {
          if (res.ok && session?.user?.id) {
            // Immediately refresh nav badge
            queryClient.invalidateQueries({
              queryKey: getUpdatesQueryKey(session.user.id),
            });
          }
        })
        .catch((error) => {
          console.warn(`Failed to track section view for "${section}":`, error);
        });
    }, 1000);

    return () => {
      clearTimeout(timer);
    };
  }, [section, session, status, queryClient]);
}
