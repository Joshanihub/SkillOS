'use client';

import React, { useEffect, useState } from 'react';
import { useSession } from 'next-auth/react';

interface NewItemsIndicatorProps {
  count: number;
}

/**
 * A badge showing the count of new items in a section.
 * Renders nothing when count is 0 or user is not authenticated.
 */
export function NewItemsIndicator({ count }: NewItemsIndicatorProps) {
  const { data: session, status } = useSession();
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  // Don't render on server or before hydration
  if (!mounted) return null;

  // Don't show for unauthenticated users
  if (status !== 'authenticated' || !session?.user) return null;

  // Don't show when count is 0
  if (count === 0) return null;

  return (
    <span
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        minWidth: '18px',
        height: '18px',
        padding: '0 5px',
        fontSize: '11px',
        fontWeight: 600,
        backgroundColor: 'var(--accent, #10b981)',
        color: 'var(--background, #ffffff)',
        borderRadius: '9px',
        marginLeft: '6px',
      }}
    >
      {count > 99 ? '99+' : count}
    </span>
  );
}
