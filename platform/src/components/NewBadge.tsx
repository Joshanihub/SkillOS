'use client';

import React from 'react';

interface NewBadgeProps {
  isNew: boolean;
}

/**
 * A small pill-style badge that displays "NEW" for items the user hasn't seen yet.
 * Returns null if isNew is false.
 */
export function NewBadge({ isNew }: NewBadgeProps) {
  if (!isNew) return null;

  return (
    <span
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        padding: '2px 8px',
        fontSize: '11px',
        fontWeight: 600,
        textTransform: 'uppercase',
        letterSpacing: '0.5px',
        backgroundColor: 'var(--accent, #10b981)',
        color: 'var(--background, #ffffff)',
        borderRadius: '12px',
        animation: 'pulse 2s cubic-bezier(0.4, 0, 0.6, 1) infinite',
      }}
    >
      NEW
      <style jsx>{`
        @keyframes pulse {
          0%, 100% {
            opacity: 1;
          }
          50% {
            opacity: 0.7;
          }
        }
      `}</style>
    </span>
  );
}
