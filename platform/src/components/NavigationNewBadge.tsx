'use client';

import { useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import styles from './NavigationNewBadge.module.css';

interface NavigationNewBadgeProps {
  section: string;
  className?: string;
}

/**
 * Dynamic NEW badge for navigation items.
 * Shows count of unviewed items in a section.
 * Automatically refreshes when route changes.
 */
export function NavigationNewBadge({ section, className }: NavigationNewBadgeProps) {
  const [count, setCount] = useState<number>(0);
  const [loading, setLoading] = useState(true);
  const pathname = usePathname();

  useEffect(() => {
    fetchNewCount();
  }, [pathname, section]);

  const fetchNewCount = async () => {
    try {
      const response = await fetch('/api/user/new-content');
      if (!response.ok) {
        setLoading(false);
        return;
      }

      const data = await response.json();
      const newContent = data.newContent;

      // Handle nested marketplace sections
      if (section === 'marketplace') {
        setCount(newContent.marketplace?.total || 0);
      } else if (section === 'marketplace-skills') {
        setCount(newContent.marketplace?.skills || 0);
      } else if (section === 'marketplace-connectors') {
        setCount(newContent.marketplace?.connectors || 0);
      } else if (section === 'marketplace-workflows') {
        setCount(newContent.marketplace?.workflows || 0);
      } else {
        // Direct section mapping
        setCount(newContent[section] || 0);
      }
    } catch (error) {
      console.error('Failed to fetch new content count:', error);
    } finally {
      setLoading(false);
    }
  };

  if (loading || count === 0) {
    return null;
  }

  return (
    <span className={`${styles.badge} ${className || ''}`}>
      {count}
    </span>
  );
}
