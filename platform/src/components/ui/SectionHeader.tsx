import React from 'react';

interface SectionHeaderProps {
  title: string;
  description?: string;
  eyebrow?: string;
  actions?: React.ReactNode;
  level?: 1 | 2;
  className?: string;
}

export function SectionHeader({
  title,
  description,
  eyebrow,
  actions,
  level = 2,
  className = '',
}: SectionHeaderProps) {
  const TitleTag = level === 1 ? 'h1' : 'h2';
  const titleClass = level === 1 ? 'display-3' : 'font-display';

  return (
    <div className={`mb-[var(--space-8)] flex flex-col items-start gap-[var(--space-4)] md:flex-row md:items-end md:justify-between ${className}`}>
      <div className="flex max-w-2xl flex-col gap-[var(--space-2)]">
        {eyebrow && <span className="overline text-accent">{eyebrow}</span>}
        <TitleTag className={titleClass}>{title}</TitleTag>
        {description && <p className="text-secondary text-lg">{description}</p>}
      </div>
      {actions && <div className="flex shrink-0 items-center gap-[var(--space-3)]">{actions}</div>}
    </div>
  );
}
