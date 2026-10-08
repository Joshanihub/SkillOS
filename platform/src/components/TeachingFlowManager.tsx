"use client";

import { useState, useEffect, useCallback } from "react";
import { usePathname } from "next/navigation";
import { CompetencyTracker, type CompetencyScore } from "./CompetencyTracker";
import { BuddyCurriculum, type LessonStep, type CurriculumPhase } from "./BuddyCurriculum";

export interface TeachingFlowState {
  currentPhase: CurriculumPhase;
  currentStep: number;
  isActive: boolean;
  hasGraduated: boolean;
  competencyScore: CompetencyScore;
}

export interface BuddyPosition {
  x: number;
  y: number;
  targetElement?: string;
  animation?: 'bounce' | 'pulse' | 'celebration' | 'idle';
}

interface TeachingFlowManagerProps {
  children: React.ReactNode;
  onStateChange?: (state: TeachingFlowState) => void;
  onPositionUpdate?: (position: BuddyPosition) => void;
}

export function TeachingFlowManager({ 
  children, 
  onStateChange, 
  onPositionUpdate 
}: TeachingFlowManagerProps) {
  const pathname = usePathname();
  const [flowState, setFlowState] = useState<TeachingFlowState>({
    currentPhase: 'WELCOME',
    currentStep: 0,
    isActive: false,
    hasGraduated: false,
    competencyScore: CompetencyTracker.getScore()
  });

  // Navigation detection and phase mapping
  const detectCurrentPhase = useCallback((path: string): CurriculumPhase => {
    if (path === '/dashboard') return 'DASHBOARD_CHECKLIST';
    if (path === '/marketplace' || path === '/skills') return 'MARKETPLACE_TOUR';
    if (path === '/start' || path.includes('skill-copy')) return 'SKILL_COPY';
    if (path === '/connectors' || path.includes('api-key')) return 'CONNECTOR_SETUP';
    return 'WELCOME';
  }, []);

  // Initialize teaching flow on mount
  useEffect(() => {
    const competencyScore = CompetencyTracker.getScore();
    const hasGraduated = competencyScore.total >= 80 && competencyScore.checklistComplete;
    
    if (!hasGraduated) {
      const currentPhase = detectCurrentPhase(pathname);
      const newState: TeachingFlowState = {
        currentPhase,
        currentStep: 0,
        isActive: true,
        hasGraduated: false,
        competencyScore
      };
      
      setFlowState(newState);
      onStateChange?.(newState);
      
      // Set initial buddy position based on phase
      const initialPosition = getBuddyPositionForPhase(currentPhase, 0);
      onPositionUpdate?.(initialPosition);
    } else {
      setFlowState(prev => ({ ...prev, hasGraduated: true, isActive: false }));
    }
  }, [pathname, detectCurrentPhase, onStateChange, onPositionUpdate]);

  // Track page navigation and update phase
  useEffect(() => {
    if (flowState.hasGraduated || !flowState.isActive) return;

    const newPhase = detectCurrentPhase(pathname);
    if (newPhase !== flowState.currentPhase) {
      const updatedState: TeachingFlowState = {
        ...flowState,
        currentPhase: newPhase,
        currentStep: 0,
        competencyScore: CompetencyTracker.getScore()
      };
      
      setFlowState(updatedState);
      onStateChange?.(updatedState);
      
      // Award points for page navigation
      CompetencyTracker.recordPageVisit(pathname);
      
      // Update buddy position for new phase
      const position = getBuddyPositionForPhase(newPhase, 0);
      onPositionUpdate?.(position);
    }
  }, [pathname, flowState, detectCurrentPhase, onStateChange, onPositionUpdate]);

  // Handle milestone completion
  const handleMilestoneComplete = useCallback((milestone: string) => {
    if (flowState.hasGraduated) return;

    // Record milestone completion
    CompetencyTracker.recordMilestone(milestone);
    
    const updatedScore = CompetencyTracker.getScore();
    const shouldGraduate = updatedScore.total >= 80 && updatedScore.checklistComplete;
    
    if (shouldGraduate) {
      const graduationState: TeachingFlowState = {
        ...flowState,
        hasGraduated: true,
        isActive: false,
        competencyScore: updatedScore
      };
      
      setFlowState(graduationState);
      onStateChange?.(graduationState);
      
      // Trigger celebration animation
      onPositionUpdate?.({
        x: window.innerWidth / 2,
        y: window.innerHeight / 2,
        animation: 'celebration'
      });
    } else {
      // Advance to next step in current phase
      const nextStep = Math.min(
        flowState.currentStep + 1,
        BuddyCurriculum.getPhaseSteps(flowState.currentPhase).length - 1
      );
      
      const updatedState: TeachingFlowState = {
        ...flowState,
        currentStep: nextStep,
        competencyScore: updatedScore
      };
      
      setFlowState(updatedState);
      onStateChange?.(updatedState);
      
      // Update buddy position for next step
      const position = getBuddyPositionForPhase(flowState.currentPhase, nextStep);
      onPositionUpdate?.(position);
    }
  }, [flowState, onStateChange, onPositionUpdate]);

  // Get current lesson step
  const getCurrentLesson = useCallback((): LessonStep | null => {
    if (flowState.hasGraduated || !flowState.isActive) return null;
    
    const phaseSteps = BuddyCurriculum.getPhaseSteps(flowState.currentPhase);
    return phaseSteps[flowState.currentStep] || null;
  }, [flowState]);

  // Expose methods for buddy interaction
  const teachingFlowAPI = {
    getCurrentLesson,
    handleMilestoneComplete,
    getFlowState: () => flowState,
    skipToPhase: (phase: CurriculumPhase) => {
      if (flowState.hasGraduated) return;
      
      const newState: TeachingFlowState = {
        ...flowState,
        currentPhase: phase,
        currentStep: 0
      };
      
      setFlowState(newState);
      onStateChange?.(newState);
      
      const position = getBuddyPositionForPhase(phase, 0);
      onPositionUpdate?.(position);
    }
  };

  return (
    <div data-teaching-flow-active={flowState.isActive}>
      {children}
      {/* Provide context to child components */}
      <script
        type="application/json"
        id="teaching-flow-context"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify({ flowState, api: teachingFlowAPI })
        }}
      />
    </div>
  );
}

// Helper function to determine buddy position based on phase and step
function getBuddyPositionForPhase(phase: CurriculumPhase, step: number): BuddyPosition {
  const basePosition = { x: 100, y: 100, animation: 'idle' as const };
  
  switch (phase) {
    case 'WELCOME':
      return { ...basePosition, x: window.innerWidth / 2, y: 200, animation: 'bounce' };
      
    case 'DASHBOARD_CHECKLIST':
      // Position near onboarding checklist
      const checklistElement = document.querySelector('[aria-labelledby="onboarding-title"]');
      if (checklistElement) {
        const rect = checklistElement.getBoundingClientRect();
        return { 
          ...basePosition, 
          x: rect.right + 20, 
          y: rect.top + 50,
          targetElement: '[aria-labelledby="onboarding-title"]',
          animation: 'pulse'
        };
      }
      return { ...basePosition, x: 400, y: 300 };
      
    case 'MARKETPLACE_TOUR':
      // Position near search or marketplace elements
      return { ...basePosition, x: 300, y: 150, animation: 'bounce' };
      
    case 'SKILL_COPY':
      // Position near skill copy buttons
      return { ...basePosition, x: 250, y: 400, animation: 'pulse' };
      
    case 'CONNECTOR_SETUP':
      // Position near API key or connector sections
      return { ...basePosition, x: 350, y: 250, animation: 'bounce' };
      
    default:
      return basePosition;
  }
}

// Track user inactivity for competency scoring
let inactivityTimer: NodeJS.Timeout;

export function trackBuddyInteraction() {
  clearTimeout(inactivityTimer);
  
  inactivityTimer = setTimeout(() => {
    CompetencyTracker.recordInactivity();
  }, 60000); // 60 seconds of inactivity
}

// Initialize interaction tracking
if (typeof window !== 'undefined') {
  ['mousedown', 'keydown', 'scroll', 'touchstart'].forEach(event => {
    document.addEventListener(event, trackBuddyInteraction, { passive: true });
  });
}