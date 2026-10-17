'use client';

import { Sparkle } from '@phosphor-icons/react';
import { useIsItemNew } from '@/lib/updates-context';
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
 * 
 * Optimization (Batch 1 Fix 4): Read from UpdatesContext instead of fetching per badge.
 * Eliminates N+1 pattern, saves 60 MB over 16 days.
 */
export function ContentNewBadge({
  itemCreatedAt,
  section,
  variant = 'label',
  className,
}: ContentNewBadgeProps) {
  const isNew = useIsItemNew(itemCreatedAt, section);

  if (!isNew) {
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
