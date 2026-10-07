'use client';

import { useEffect, useState, useRef } from 'react';
import { usePathname } from 'next/navigation';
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
 * Automatically refreshes when route changes.
 */
export function NavigationNewBadge({ section, className }: NavigationNewBadgeProps) {
  const [count, setCount] = useState<number>(0);
  const [loading, setLoading] = useState(true);
  const [showTooltip, setShowTooltip] = useState(false);
  const [isHovering, setIsHovering] = useState(false);
  const pathname = usePathname();
  const badgeRef = useRef<HTMLElement>(null);
  const hoverTimeoutRef = useRef<NodeJS.Timeout | undefined>(undefined);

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

  useEffect(() => {
    (async () => {
      await fetchNewCount();
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname, section]);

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
        anchorRef={badgeRef as unknown as React.RefObject<HTMLElement>}
      />
    </>
  );
}
