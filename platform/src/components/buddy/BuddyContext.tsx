"use client";

import { createContext, useContext, useReducer, useCallback, ReactNode, useEffect } from "react";

// Buddy state types
export type BuddyMood = "idle" | "excited" | "pointing" | "celebrating" | "thinking" | "supportive";

export interface BuddyStep {
  id: string;
  title: string;
  description: string;
  targetElement?: string; // CSS selector for element to highlight
  completed: boolean;
}

export interface BuddyState {
  currentStep: string | null;
  competencyLevel: number; // 0-100
  isGraduated: boolean;
  activeHighlight: string | null; // CSS selector of highlighted element
  buddyPosition: { x: number; y: number };
  buddyMood: BuddyMood;
  isVisible: boolean;
  steps: BuddyStep[];
  message: string;
  isTyping: boolean;
}

type BuddyAction =
  | { type: "SET_CURRENT_STEP"; stepId: string }
  | { type: "COMPLETE_STEP"; stepId: string }
  | { type: "SET_COMPETENCY"; level: number }
  | { type: "SET_GRADUATED"; graduated: boolean }
  | { type: "SET_HIGHLIGHT"; selector: string | null }
  | { type: "SET_POSITION"; x: number; y: number }
  | { type: "SET_MOOD"; mood: BuddyMood }
  | { type: "SET_VISIBILITY"; visible: boolean }
  | { type: "SET_MESSAGE"; message: string }
  | { type: "SET_TYPING"; typing: boolean }
  | { type: "ADD_STEP"; step: BuddyStep }
  | { type: "RESET_BUDDY" };

const initialState: BuddyState = {
  currentStep: null,
  competencyLevel: 0,
  isGraduated: false,
  activeHighlight: null,
  buddyPosition: { x: 85, y: 75 }, // Position in bottom right but visible
  buddyMood: "idle",
  isVisible: true,
  steps: [
    {
      id: "welcome",
      title: "Welcome to SkillOS",
      description: "Let me introduce you to the platform and help you get started",
      targetElement: ".dashboard-header",
      completed: false
    },
    {
      id: "explore-skills",
      title: "Browse Available Skills",
      description: "Learn how to find and activate skills for your AI assistant",
      targetElement: "#dash-nav-search-skills",
      completed: false
    },
    {
      id: "api-keys",
      title: "Set Up API Access",
      description: "Create your first API key to connect your AI tools",
      targetElement: "#dash-nav-api-keys",
      completed: false
    },
    {
      id: "first-skill",
      title: "Activate Your First Skill",
      description: "Try activating a skill and see how it works",
      targetElement: "#dashboard-studio-btn",
      completed: false
    },
    {
      id: "advanced-features",
      title: "Explore Advanced Features",
      description: "Discover workflows, memory layer, and more powerful tools",
      targetElement: "#dash-nav-workflow-drafts",
      completed: false
    }
  ],
  message: "👋 Hi! I'm your SkillOS buddy. I'll help you learn the platform step by step. Click me to get started!",
  isTyping: false,
};

function buddyReducer(state: BuddyState, action: BuddyAction): BuddyState {
  switch (action.type) {
    case "SET_CURRENT_STEP":
      return { ...state, currentStep: action.stepId };

    case "COMPLETE_STEP":
      const updatedSteps = state.steps.map(step =>
        step.id === action.stepId ? { ...step, completed: true } : step
      );
      const completedCount = updatedSteps.filter(step => step.completed).length;
      const newCompetency = Math.min((completedCount / updatedSteps.length) * 100, 100);

      return {
        ...state,
        steps: updatedSteps,
        competencyLevel: newCompetency,
        isGraduated: newCompetency >= 100,
        buddyMood: newCompetency >= 100 ? "celebrating" : "excited"
      };

    case "SET_COMPETENCY":
      return {
        ...state,
        competencyLevel: Math.max(0, Math.min(100, action.level)),
        isGraduated: action.level >= 100
      };

    case "SET_GRADUATED":
      return { ...state, isGraduated: action.graduated };

    case "SET_HIGHLIGHT":
      return { ...state, activeHighlight: action.selector };

    case "SET_POSITION":
      return { ...state, buddyPosition: { x: action.x, y: action.y } };

    case "SET_MOOD":
      return { ...state, buddyMood: action.mood };

    case "SET_VISIBILITY":
      return { ...state, isVisible: action.visible };

    case "SET_MESSAGE":
      return { ...state, message: action.message };

    case "SET_TYPING":
      return { ...state, isTyping: action.typing };

    case "ADD_STEP":
      return { ...state, steps: [...state.steps, action.step] };

    case "RESET_BUDDY":
      return { ...initialState, steps: state.steps };

    default:
      return state;
  }
}

interface BuddyContextValue {
  state: BuddyState;
  setCurrentStep: (stepId: string) => void;
  completeStep: (stepId: string) => void;
  setCompetency: (level: number) => void;
  setGraduated: (graduated: boolean) => void;
  setHighlight: (selector: string | null) => void;
  setPosition: (x: number, y: number) => void;
  setMood: (mood: BuddyMood) => void;
  setVisibility: (visible: boolean) => void;
  setMessage: (message: string) => void;
  setTyping: (typing: boolean) => void;
  addStep: (step: BuddyStep) => void;
  resetBuddy: () => void;
}

const BuddyContext = createContext<BuddyContextValue | undefined>(undefined);

export function BuddyProvider({ children }: { children: ReactNode }) {
  const [state, dispatch] = useReducer(buddyReducer, initialState);

  // Handle element highlighting
  useEffect(() => {
    const handleHighlighting = () => {
      // Clear previous highlights
      const previousHighlights = document.querySelectorAll('.buddy-highlight');
      previousHighlights.forEach(el => el.classList.remove('buddy-highlight'));

      // Add new highlight if active
      if (state.activeHighlight) {
        const targetElement = document.querySelector(state.activeHighlight);
        if (targetElement) {
          targetElement.classList.add('buddy-highlight');
        }
      }
    };

    handleHighlighting();

    return () => {
      // Cleanup highlights on unmount
      const highlights = document.querySelectorAll('.buddy-highlight');
      highlights.forEach(el => el.classList.remove('buddy-highlight'));
    };
  }, [state.activeHighlight]);

  const setCurrentStep = useCallback((stepId: string) => {
    dispatch({ type: "SET_CURRENT_STEP", stepId });
  }, []);

  const completeStep = useCallback((stepId: string) => {
    dispatch({ type: "COMPLETE_STEP", stepId });
  }, []);

  const setCompetency = useCallback((level: number) => {
    dispatch({ type: "SET_COMPETENCY", level });
  }, []);

  const setGraduated = useCallback((graduated: boolean) => {
    dispatch({ type: "SET_GRADUATED", graduated });
  }, []);

  const setHighlight = useCallback((selector: string | null) => {
    dispatch({ type: "SET_HIGHLIGHT", selector });
  }, []);

  const setPosition = useCallback((x: number, y: number) => {
    dispatch({ type: "SET_POSITION", x, y });
  }, []);

  const setMood = useCallback((mood: BuddyMood) => {
    dispatch({ type: "SET_MOOD", mood });
  }, []);

  const setVisibility = useCallback((visible: boolean) => {
    dispatch({ type: "SET_VISIBILITY", visible });
  }, []);

  const setMessage = useCallback((message: string) => {
    dispatch({ type: "SET_MESSAGE", message });
  }, []);

  const setTyping = useCallback((typing: boolean) => {
    dispatch({ type: "SET_TYPING", typing });
  }, []);

  const addStep = useCallback((step: BuddyStep) => {
    dispatch({ type: "ADD_STEP", step });
  }, []);

  const resetBuddy = useCallback(() => {
    dispatch({ type: "RESET_BUDDY" });
  }, []);

  const contextValue: BuddyContextValue = {
    state,
    setCurrentStep,
    completeStep,
    setCompetency,
    setGraduated,
    setHighlight,
    setPosition,
    setMood,
    setVisibility,
    setMessage,
    setTyping,
    addStep,
    resetBuddy,
  };

  return (
    <BuddyContext.Provider value={contextValue}>
      {children}
    </BuddyContext.Provider>
  );
}

export function useBuddy() {
  const context = useContext(BuddyContext);
  if (context === undefined) {
    throw new Error("useBuddy must be used within a BuddyProvider");
  }
  return context;
}