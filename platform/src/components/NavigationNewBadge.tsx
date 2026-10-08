'use client';

import { useEffect, useState, useRef } from 'react';
import { usePathname } from 'next/navigation';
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
  const { loading, refreshCounts } = useUpdates();
  const [showTooltip, setShowTooltip] = useState(false);
  const [isHovering, setIsHovering] = useState(false);
  const pathname = usePathname();
  const badgeRef = useRef<HTMLSpanElement>(null);
  const hoverTimeoutRef = useRef<NodeJS.Timeout | undefined>(undefined);

  // Refresh counts when pathname changes
  useEffect(() => {
    refreshCounts();
  }, [pathname, refreshCounts]);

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

  const handleClose = () => {
    setShowTooltip(false);
    setIsHovering(false);
  };

  const handleMarkRead = async () => {
    // Context will handle the refresh after marking as read
  };

  if (loading || count === 0) {
    return null;
  }

  return (
    <>
      <span
        ref={badgeRef}
        className={`${styles.badge} ${className || ''}`}
        onMouseEnter={() => setIsHovering(true)}
        onMouseLeave={() => setIsHovering(false)}
        onClick={() => setShowTooltip(true)}
      >
        {count}
      </span>

      <UpdatesTooltip
        section={section}
        show={showTooltip}
        onClose={handleClose}
        anchorRef={badgeRef}
        onMarkRead={handleMarkRead}
      />
    </>
  );
}
