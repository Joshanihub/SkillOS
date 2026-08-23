import React from 'react';

interface AppShellProps {
  children: React.ReactNode;
  className?: string;
  variant?: 'default' | 'narrow' | 'wide' | 'dashboard';
}

export function AppShell({ children, className = '', variant = 'default' }: AppShellProps) {
  if (variant === 'dashboard') {
    return <div className={`dashboard__main ${className}`}>{children}</div>;
  }
  
  const widthClass = 
    variant === 'narrow' ? 'container--narrow' : 
    variant === 'wide' ? 'container--wide' : '';

  return (
    <div className={`page-body ${className}`}>
      <div className={`container ${widthClass}`}>
        {children}
      </div>
    </div>
  );
}
