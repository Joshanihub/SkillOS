'use client';

import { useSession } from 'next-auth/react';
import { useQuery } from '@tanstack/react-query';
import { X, Sparkle } from '@phosphor-icons/react';
import { useUpdates } from '@/lib/updates-context';
import { getSectionUpdatesQueryKey } from '@/lib/updates-query-policy';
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
 * Uses unified update system for consistent data.
 */
export function UpdatesTooltip({ section, show, onClose, anchorRef, onMarkRead }: UpdatesTooltipProps) {
  const { data: session } = useSession();
  const userId = session?.user?.id;
  const { markSectionRead } = useUpdates();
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

  const handleMarkRead = async () => {
    try {
      await markSectionRead(section);
      onMarkRead?.();
      onClose();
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
                <div key={index} className={styles.updateItem}>
                  <h4 className={styles.updateTitle}>{update.title}</h4>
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
