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
  const [markingViewed, setMarkingViewed] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [retryKind, setRetryKind] = useState<'count' | 'mark' | null>(null);

  useEffect(() => {
    fetchNewCount();
  }, [section]);

  const fetchNewCount = async () => {
    try {
      const response = await fetch('/api/user/new-content');
      if (!response.ok) {
        throw new Error(`Request failed with status ${response.status}`);
      }

      const data = await response.json();
      const newContent = data.newContent;
      const nextCount = section === 'marketplace'
        ? newContent.marketplace?.total
        : newContent[section];
      if (!Number.isSafeInteger(nextCount) || nextCount < 0) {
        throw new Error('The update count response was invalid.');
      }

      // Map section to count
      setCount(nextCount);
      setError(null);
      setRetryKind(null);
    } catch {
      setError('New-item count is temporarily unavailable.');
      setRetryKind('count');
    } finally {
      setLoading(false);
    }
  };

  const handleMarkAsViewed = async () => {
    setMarkingViewed(true);
    setError(null);
    try {
      const response = await fetch('/api/user/section-views', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ section }),
      });
      const result = await response.json();
      if (!response.ok || result.success !== true) {
        throw new Error('The section view was not saved.');
      }
      setCount(0);
      setRetryKind(null);
      onMarkAsViewed?.();
    } catch {
      setError('Could not mark this section as viewed. Try again.');
      setRetryKind('mark');
    } finally {
      setMarkingViewed(false);
    }
  };

  if (loading || (count === 0 && !error)) {
    return null;
  }

  return (
    <div className={`${styles.container} ${className || ''}`}>
      <div className={styles.indicator}>
        <Sparkle weight="fill" size={16} className={styles.icon} />
        {error ? (
          <span className={styles.text} role="alert">{error}</span>
        ) : (
          <span className={styles.text}>
            {count} new {count === 1 ? 'item' : 'items'} since your last visit
          </span>
        )}
      </div>
      {showMarkAsViewed && (
        <button
          type="button"
          onClick={handleMarkAsViewed}
          className={styles.button}
          disabled={markingViewed || count === 0}
        >
          {markingViewed ? 'Saving…' : 'Mark all as viewed'}
        </button>
      )}
      {error && (
        <button
          type="button"
          className={styles.button}
          disabled={loading || markingViewed}
          onClick={() => {
            if (retryKind === 'mark') {
              void handleMarkAsViewed();
            } else {
              setLoading(true);
              void fetchNewCount();
            }
          }}
        >
          Retry
        </button>
      )}
    </div>
  );
}
