'use client';

import { useCallback, useEffect, useState, useRef } from 'react';
import { useUpdates, useSectionCount } from '@/lib/updates-context';
import { UpdatesTooltip } from './UpdatesTooltip';
import styles from './NavigationNewBadge.module.css';

interface NavigationNewBadgeProps {
  section: string;
  className?: string;
}

/**
 * Dynamic NEW badge for navigation items.
 * Shows count of unviewed items in a section.
 * Opens updates tooltip on hover.
 * Automatically refreshes via unified context.
 */
export function NavigationNewBadge({ section, className }: NavigationNewBadgeProps) {
  const count = useSectionCount(section);
  const { loading, error, refreshCounts } = useUpdates();
  const [showTooltip, setShowTooltip] = useState(false);
  const [isHovering, setIsHovering] = useState(false);
  const hoverTimeoutRef = useRef<NodeJS.Timeout | undefined>(undefined);



  useEffect(() => {
    // Show tooltip after 500ms of hovering
    if (isHovering) {
      hoverTimeoutRef.current = setTimeout(() => {
        setShowTooltip(true);
      }, 500);
    } else {
      if (hoverTimeoutRef.current) {
        clearTimeout(hoverTimeoutRef.current);
      }
    }

    return () => {
      if (hoverTimeoutRef.current) {
        clearTimeout(hoverTimeoutRef.current);
      }
    };
  }, [isHovering]);

  const handleClose = useCallback(() => {
    setShowTooltip(false);
    setIsHovering(false);
  }, []);

  const openTooltip = (event?: React.SyntheticEvent) => {
    event?.preventDefault();
    event?.stopPropagation();
    if (error) void refreshCounts();
    setShowTooltip(true);
  };

  const handleBadgeKeyDown = (event: React.KeyboardEvent<HTMLSpanElement>) => {
    if (event.key === 'Enter' || event.key === ' ') {
      openTooltip(event);
    }
  };

  const sectionLabel = section.replaceAll('-', ' ');

  if (loading || (count === 0 && !error)) {
    return null;
  }

  return (
    <>
      <span
        className={`${styles.badge} ${error ? styles.badgeError : ''} ${className || ''}`}
        role="button"
        tabIndex={0}
        aria-haspopup="dialog"
        aria-expanded={showTooltip}
        aria-label={error
          ? `Updates for ${sectionLabel} could not be refreshed. Activate to retry and open update details.`
          : `${count} new ${sectionLabel} updates. Open update details.`}
        onMouseEnter={() => setIsHovering(true)}
        onMouseLeave={() => setIsHovering(false)}
        onClick={openTooltip}
        onKeyDown={handleBadgeKeyDown}
      >
        {count > 0 ? count : "!"}
      </span>

      <UpdatesTooltip
        section={section}
        show={showTooltip}
        onClose={handleClose}
      />
    </>
  );
}
