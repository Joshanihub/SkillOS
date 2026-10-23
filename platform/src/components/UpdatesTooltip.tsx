'use client';

import { useEffect, useRef, useState } from 'react';
import { useSession } from 'next-auth/react';
import Link from 'next/link';
import { createPortal } from 'react-dom';
import { useQuery } from '@tanstack/react-query';
import { X, Sparkle } from '@phosphor-icons/react';
import { useUpdates } from '@/lib/updates-context';
import { getSectionUpdatesQueryKey } from '@/lib/updates-query-policy';
import styles from './UpdatesTooltip.module.css';

interface Update {
  id?: string;
  title: string;
  description: string;
  link?: string;
  date?: string;
  isRead?: boolean;
}

interface UpdatesTooltipProps {
  section: string;
  show: boolean;
  onClose: () => void;
}

/**
 * Tooltip modal that shows update details on hover.
 * Prevents content overflow with proper max-height and scrolling.
 * Uses unified update system for consistent data.
 */
export function UpdatesTooltip({ section, show, onClose }: UpdatesTooltipProps) {
  const { data: session } = useSession();
  const userId = session?.user?.id;
  const { markSectionRead } = useUpdates();
  const dialogRef = useRef<HTMLDivElement>(null);
  const [isMarkingRead, setIsMarkingRead] = useState(false);
  const [markReadError, setMarkReadError] = useState<string | null>(null);
  const updatesQuery = useQuery({
    queryKey: getSectionUpdatesQueryKey(userId ?? 'anonymous', section, 3),
    queryFn: async (): Promise<Update[]> => {
      const params = new URLSearchParams({ section, limit: '3' });
      const response = await fetch(`/api/sections/updates?${params.toString()}`);
      if (!response.ok) {
        throw new Error(`Updates request failed with status ${response.status}`);
      }

      const payload: { entries?: Update[] } = await response.json();
      if (!Array.isArray(payload.entries)) {
        throw new Error('Updates response had an invalid format');
      }
      return payload.entries;
    },
    enabled: show && Boolean(userId),
    staleTime: 5 * 60_000,
    refetchOnWindowFocus: false,
    refetchIntervalInBackground: false,
    retry: false,
  });
  const updates = updatesQuery.data ?? [];

  useEffect(() => {
    if (!show) return;

    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const dialog = dialogRef.current;
    const getFocusableElements = () => Array.from(
      dialog?.querySelectorAll<HTMLElement>('button:not(:disabled), a[href], [tabindex]:not([tabindex="-1"])') ?? []
    );

    getFocusableElements()[0]?.focus();

    const handleDialogKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
        return;
      }
      if (event.key !== 'Tab') return;

      const focusableElements = getFocusableElements();
      const first = focusableElements[0];
      const last = focusableElements[focusableElements.length - 1];
      if (!first || !last) return;
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener('keydown', handleDialogKeyDown);
    return () => {
      document.removeEventListener('keydown', handleDialogKeyDown);
      previousFocus?.focus();
    };
  }, [onClose, show]);

  const handleMarkRead = async () => {
    if (isMarkingRead) return;
    setIsMarkingRead(true);
    setMarkReadError(null);
    try {
      await markSectionRead(section);
      onClose();
    } catch (error) {
      console.error('Failed to mark as read:', error);
      setMarkReadError('Updates could not be marked as read. Check your connection and try again.');
    } finally {
      setIsMarkingRead(false);
    }
  };

  if (!show || typeof document === 'undefined') return null;

  const getSectionTitle = () => {
    switch (section) {
      case 'connectors': return 'Connectors Update';
      case 'skills': return 'Skills Update';
      case 'marketplace': return 'Marketplace Update';
      case 'workflows': return 'Workflows Update';
      default: return 'Platform Update';
    }
  };

  return createPortal(
    <>
      <div className={styles.overlay} onClick={(event) => { event.stopPropagation(); onClose(); }} />
      <div ref={dialogRef} className={styles.tooltip} role="dialog" aria-modal="true" aria-label={getSectionTitle()} onClick={(event) => event.stopPropagation()}>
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
          {updatesQuery.isLoading ? (
            <div className={styles.loading}>Loading updates...</div>
          ) : updatesQuery.isError ? (
            <div className={styles.empty} role="alert">
              <p>Updates could not be loaded.</p>
              <button
                type="button"
                onClick={() => void updatesQuery.refetch()}
                disabled={updatesQuery.isFetching}
              >
                {updatesQuery.isFetching ? 'Loading...' : 'Try again'}
              </button>
            </div>
          ) : updates.length === 0 ? (
            <div className={styles.empty}>No recent updates</div>
          ) : (
            <div className={styles.updatesList}>
              {updates.map((update, index) => (
                <div key={update.id ?? `${update.title}-${index}`} className={styles.updateItem}>
                  <div className={styles.updateHeading}>
                    <h4 className={styles.updateTitle}>{update.title}</h4>
                    {update.isRead !== undefined && (
                      <span className={update.isRead ? styles.readState : styles.unreadState}>
                        {update.isRead ? 'Read' : 'New'}
                      </span>
                    )}
                  </div>
                  <p className={styles.updateDescription}>{update.description}</p>
                  {update.date && (
                    <span className={styles.updateDate}>{update.date}</span>
                  )}
                  {update.link && (
                    <a href={update.link} className={styles.updateLink}>
                      View details →
                    </a>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        <div className={styles.footer}>
          <Link href="/changelog" className={styles.viewAllLink}>
            See full release →
          </Link>
          <button
            type="button"
            onClick={handleMarkRead}
            className={styles.markReadButton}
            disabled={isMarkingRead}
          >
            {isMarkingRead ? 'Marking as read…' : 'Mark as read'}
          </button>
        </div>
        {markReadError && <p className={styles.actionError} role="alert">{markReadError}</p>}
      </div>
    </>,
    document.body,
  );
}
