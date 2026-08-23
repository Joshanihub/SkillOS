import React from 'react';
import { WarningCircle, Info, Database } from '@phosphor-icons/react/dist/ssr';

interface EmptyStateProps {
  title: string;
  description: string;
  action?: React.ReactNode;
  icon?: 'info' | 'warning' | 'database';
  className?: string;
}

export function EmptyState({ title, description, action, icon = 'info', className = '' }: EmptyStateProps) {
  const Icon = icon === 'warning' ? WarningCircle : icon === 'database' ? Database : Info;
  
  return (
    <div className={`flex flex-col items-center justify-center rounded-2xl border border-dashed border-border-default bg-surface-1 p-[var(--space-12)] text-center ${className}`}>
      <div className="mb-[var(--space-4)] flex h-12 w-12 items-center justify-center rounded-xl bg-surface-2 text-text-tertiary">
        <Icon size={24} weight="duotone" />
      </div>
      <h3 className="mb-[var(--space-2)] text-lg font-semibold text-text-primary">{title}</h3>
      <p className="mb-[var(--space-6)] max-w-sm text-sm text-text-secondary">{description}</p>
      {action && <div>{action}</div>}
    </div>
  );
}
