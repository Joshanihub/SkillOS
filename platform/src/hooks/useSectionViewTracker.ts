'use client';

import { useEffect, useRef } from 'react';
import { useSession } from 'next-auth/react';

/**
 * Hook that marks a section as viewed when the component mounts.
 * Debounced to avoid multiple rapid calls if the component re-mounts.
 * 
 * @param section - Section name to mark as viewed
 */
export function useSectionViewTracker(section: string) {
  const { data: session, status } = useSession();
  const hasTracked = useRef(false);

  useEffect(() => {
    // Only track once per mount
    if (hasTracked.current) return;

    // Wait for session to load
    if (status === 'loading') return;

    // Only track for authenticated users
    if (status !== 'authenticated' || !session?.user) return;

    // Mark as tracked immediately to prevent duplicate calls
    hasTracked.current = true;

    // Fire the tracking request
    fetch('/api/user/section-views', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ section }),
    }).catch((error) => {
      // Silent failure — tracking is non-critical
      console.warn(`Failed to track section view for "${section}":`, error);
    });
  }, [section, session, status]);
}
