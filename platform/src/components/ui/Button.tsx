import React from 'react';
import Link from 'next/link';

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'ghost' | 'outline';
  size?: 'sm' | 'md' | 'lg' | 'xl';
  href?: string;
  children: React.ReactNode;
}

export function Button({ variant = 'primary', size = 'md', href, className = '', children, ...props }: ButtonProps) {
  const baseClass = `btn btn--${variant} ${size !== 'md' ? `btn--${size}` : ''} ${className}`;
  
  if (href) {
    return (
      <Link href={href} className={baseClass}>
        {children}
      </Link>
    );
  }

  return (
    <button className={baseClass} {...props}>
      {children}
    </button>
  );
}
