import React from 'react';
import Link from 'next/link';

interface CardProps {
  children: React.ReactNode;
  className?: string;
  href?: string;
  interactive?: boolean;
  glass?: boolean;
}

export function Card({ children, className = '', href, interactive, glass }: CardProps) {
  const baseClass = `card ${glass ? 'card--glass' : ''} ${interactive || href ? 'card--interactive' : ''} ${className}`;
  
  if (href) {
    return (
      <Link href={href} className={baseClass}>
        {children}
      </Link>
    );
  }

  return (
    <div className={baseClass}>
      {children}
    </div>
  );
}
