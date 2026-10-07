'use client';

import { useEffect, useState } from 'react';
import { Sparkle } from '@phosphor-icons/react';
import styles from './ContentNewBadge.module.css';

interface ContentNewBadgeProps {
  itemCreatedAt: Date | string;
  section: string;
  variant?: 'label' | 'icon' | 'inline';
  className?: string;
}

/**
 * NEW badge for individual content items (cards, list items, table rows).
 * Shows if the item was created after the user's last view of the section.
 */
export function ContentNewBadge({
  itemCreatedAt,
  section,
  variant = 'label',
  className,
}: ContentNewBadgeProps) {
  const [isNew, setIsNew] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    checkIfNew();
  }, [itemCreatedAt, section]);

  const checkIfNew = async () => {
    try {
      const response = await fetch('/api/user/section-views');
      if (!response.ok) {
        setLoading(false);
        return;
      }

      const data = await response.json();
      const sectionView = data.sectionViews?.find(
        (v: { section: string }) => v.section === section
      );

      const itemDate = new Date(itemCreatedAt);
      
      if (!sectionView) {
        // Never viewed this section - all items are new
        setIsNew(true);
      } else {
        const lastViewedAt = new Date(sectionView.lastViewedAt);
        setIsNew(itemDate > lastViewedAt);
      }
    } catch (error) {
      console.error('Failed to check if item is new:', error);
    } finally {
      setLoading(false);
    }
  };

  if (loading || !isNew) {
    return null;
  }

  if (variant === 'icon') {
    return (
      <Sparkle
        weight="fill"
        className={`${styles.icon} ${className || ''}`}
        size={16}
      />
    );
  }

  if (variant === 'inline') {
    return (
      <span className={`${styles.inline} ${className || ''}`}>
        <Sparkle weight="fill" size={12} />
        NEW
      </span>
    );
  }

  return (
    <span className={`${styles.label} ${className || ''}`}>
      <Sparkle weight="fill" size={12} />
      NEW
    </span>
  );
}
