'use client';

import { useEffect, useState } from 'react';
import { Sparkle } from '@phosphor-icons/react';
import styles from './SectionNewIndicator.module.css';

interface SectionNewIndicatorProps {
  section: string;
  className?: string;
  showMarkAsViewed?: boolean;
  onMarkAsViewed?: () => void;
}

/**
 * Section-level NEW indicator for page headers.
 * Shows summary of unviewed items with optional "Mark all as viewed" action.
 */
export function SectionNewIndicator({
  section,
  className,
  showMarkAsViewed = false,
  onMarkAsViewed,
}: SectionNewIndicatorProps) {
  const [count, setCount] = useState(0);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetchNewCount();
  }, [section]);

  const fetchNewCount = async () => {
    try {
      const response = await fetch('/api/user/new-content');
      if (!response.ok) {
        setLoading(false);
        return;
      }

      const data = await response.json();
      const newContent = data.newContent;

      // Map section to count
      if (section === 'marketplace') {
        setCount(newContent.marketplace?.total || 0);
      } else {
        setCount(newContent[section] || 0);
      }
    } catch (error) {
      console.error('Failed to fetch new content count:', error);
    } finally {
      setLoading(false);
    }
  };

  const handleMarkAsViewed = async () => {
    try {
      await fetch('/api/user/section-views', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ section }),
      });
      setCount(0);
      onMarkAsViewed?.();
    } catch (error) {
      console.error('Failed to mark section as viewed:', error);
    }
  };

  if (loading || count === 0) {
    return null;
  }

  return (
    <div className={`${styles.container} ${className || ''}`}>
      <div className={styles.indicator}>
        <Sparkle weight="fill" size={16} className={styles.icon} />
        <span className={styles.text}>
          {count} new {count === 1 ? 'item' : 'items'} since your last visit
        </span>
      </div>
      {showMarkAsViewed && (
        <button
          onClick={handleMarkAsViewed}
          className={styles.button}
        >
          Mark all as viewed
        </button>
      )}
    </div>
  );
}
