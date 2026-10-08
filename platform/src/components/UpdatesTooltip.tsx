'use client';

import { useEffect, useState } from 'react';
import { X, Sparkle } from '@phosphor-icons/react';
import styles from './UpdatesTooltip.module.css';

interface Update {
  title: string;
  description: string;
  link?: string;
  date?: string;
}

interface UpdatesTooltipProps {
  section: string;
  show: boolean;
  onClose: () => void;
  anchorRef?: React.RefObject<HTMLSpanElement | null>;
  onMarkRead?: () => void;
}

/**
 * Tooltip modal that shows update details on hover.
 * Prevents content overflow with proper max-height and scrolling.
 */
export function UpdatesTooltip({ section, show, onClose, anchorRef, onMarkRead }: UpdatesTooltipProps) {
  const [updates, setUpdates] = useState<Update[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (show) {
      fetchUpdates();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [show, section]);

  const fetchUpdates = async () => {
    try {
      // Fetch updates for this section
      const response = await fetch(`/api/changelog?section=${section}&limit=3`);
      if (!response.ok) {
        setLoading(false);
        return;
      }

      const data = await response.json();
      // The API returns { entries, pagination }
      const entries = data.entries || [];

      // Map changelog entries to Update interface
      const mappedUpdates: Update[] = entries.map((entry: any) => ({
        title: entry.title,
        description: entry.description,
        date: new Date(entry.releaseDate).toLocaleDateString('en-US', {
          month: 'short',
          day: 'numeric',
          year: 'numeric',
        }),
      }));

      setUpdates(mappedUpdates);
    } catch (error) {
      console.error('Failed to fetch updates:', error);
    } finally {
      setLoading(false);
    }
  };

  const handleMarkRead = async () => {
    try {
      const response = await fetch('/api/user/mark-viewed', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ section }),
      });

      if (response.ok) {
        onMarkRead?.();
        onClose();
      }
    } catch (error) {
      console.error('Failed to mark as read:', error);
    }
  };

  if (!show) return null;

  const getSectionTitle = () => {
    switch (section) {
      case 'connectors': return 'Connectors Update';
      case 'skills': return 'Skills Update';
      case 'marketplace': return 'Marketplace Update';
      case 'workflows': return 'Workflows Update';
      default: return 'Platform Update';
    }
  };

  return (
    <>
      <div className={styles.overlay} onClick={onClose} />
      <div className={styles.tooltip}>
        <div className={styles.header}>
          <div className={styles.headerTitle}>
            <Sparkle size={18} weight="fill" />
            <span>{getSectionTitle()}</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className={styles.closeButton}
            aria-label="Close updates"
          >
            <X size={16} />
          </button>
        </div>

        <div className={styles.content}>
          {loading ? (
            <div className={styles.loading}>Loading updates...</div>
          ) : updates.length === 0 ? (
            <div className={styles.empty}>No recent updates</div>
          ) : (
            <div className={styles.updatesList}>
              {updates.map((update, index) => (
                <div key={index} className={styles.updateItem}>
                  <h4 className={styles.updateTitle}>{update.title}</h4>
                  <p className={styles.updateDescription}>{update.description}</p>
                  {update.date && (
                    <span className={styles.updateDate}>{update.date}</span>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        <div className={styles.footer}>
          <a href="/changelog" className={styles.viewAllLink}>
            See full release →
          </a>
          <button
            type="button"
            onClick={handleMarkRead}
            className={styles.markReadButton}
          >
            Mark as read
          </button>
        </div>
      </div>
    </>
  );
}
