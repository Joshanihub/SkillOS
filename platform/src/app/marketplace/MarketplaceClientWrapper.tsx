'use client';

import { useSectionViewTracker } from '@/hooks/useSectionViewTracker';

interface MarketplaceClientWrapperProps {
  children: React.ReactNode;
  lastViewedAt: string | null;
}

/**
 * Client-side wrapper for the marketplace page that tracks section views.
 */
export function MarketplaceClientWrapper({ children, lastViewedAt }: MarketplaceClientWrapperProps) {
  useSectionViewTracker('marketplace');
  
  return <>{children}</>;
}
