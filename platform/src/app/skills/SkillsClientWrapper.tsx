'use client';

import { useEffect } from 'react';
import { useSectionViewTracker } from '@/hooks/useSectionViewTracker';

interface SkillsClientWrapperProps {
  children: React.ReactNode;
  lastViewedAt: string | null;
}

/**
 * Client-side wrapper for the skills page that tracks section views.
 */
export function SkillsClientWrapper({ children, lastViewedAt }: SkillsClientWrapperProps) {
  useSectionViewTracker('skills');
  
  return <>{children}</>;
}
