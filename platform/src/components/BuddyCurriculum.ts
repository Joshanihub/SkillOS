/**
 * BuddyCurriculum - Complete lesson progression and curriculum definitions
 * Defines the step-by-step learning path from welcome to graduation
 */

export type CurriculumPhase = 
  | 'WELCOME'
  | 'DASHBOARD_CHECKLIST' 
  | 'MARKETPLACE_TOUR'
  | 'SKILL_COPY'
  | 'CONNECTOR_SETUP'
  | 'GRADUATION';

export interface LessonStep {
  id: string;
  title: string;
  content: string;
  actionPrompt?: string;
  targetElement?: string;
  successCriteria: string[];
  nextAction?: 'wait_for_user' | 'auto_advance' | 'check_completion';
  points?: number;
}

export interface CurriculumPhaseDefinition {
  phase: CurriculumPhase;
  title: string;
  description: string;
  steps: LessonStep[];
  completionCriteria: string[];
  minimumScore?: number;
}

/**
 * Complete curriculum covering all major platform features
 */
const CURRICULUM: Record<CurriculumPhase, CurriculumPhaseDefinition> = {
  WELCOME: {
    phase: 'WELCOME',
    title: 'Welcome to SkillOS!',
    description: 'Get started with your personal AI assistant buddy',
    steps: [
      {
        id: 'welcome_intro',
        title: '👋 Hello there!',
        content: "I'm your SkillOS buddy! I'll guide you step-by-step through the platform until you're comfortable working independently. Ready to become a SkillOS expert?",
        actionPrompt: "Let's begin your journey!",
        successCriteria: ['User acknowledges welcome message'],
        nextAction: 'wait_for_user',
        points: 5
      },
      {
        id: 'welcome_overview',
        title: '🚀 What we\'ll cover',
        content: "Together, we'll explore the dashboard checklist, browse the skill marketplace, copy your first expert blueprint, and set up integrations. Each step builds your confidence!",
        successCriteria: ['User understands the overview'],
        nextAction: 'auto_advance'
      }
    ],
    completionCriteria: ['All introduction steps viewed'],
    minimumScore: 5
  },

  DASHBOARD_CHECKLIST: {
    phase: 'DASHBOARD_CHECKLIST',
    title: 'Dashboard Mastery',
    description: 'Complete your onboarding checklist and understand the dashboard',
    steps: [
      {
        id: 'checklist_intro',
        title: '📋 Your Onboarding Checklist',
        content: "Perfect! You're on the dashboard. See that checklist? These three items will set you up for success. Let's go through each one together.",
        targetElement: '[aria-labelledby="onboarding-title"]',
        actionPrompt: "I'll guide you through each item",
        successCriteria: ['User sees checklist section'],
        nextAction: 'wait_for_user',
        points: 5
      },
      {
        id: 'checklist_first_skill',
        title: '✨ Try Your First Skill',
        content: "The most important step! Click 'Open quick guide' to learn how to copy expert guidance into any AI assistant. This is the core of what makes SkillOS powerful.",
        targetElement: 'a[href="/start"]',
        actionPrompt: "Click the quick guide link",
        successCriteria: ['User clicks quick guide link'],
        nextAction: 'check_completion',
        points: 10
      },
      {
        id: 'checklist_browse_specialists',
        title: '📚 Explore Specialists',
        content: "Next, let's explore our 53 vetted specialists. Each one is an expert in their domain, ready to help with your specific tasks.",
        targetElement: 'button:contains("Browse specialists")',
        actionPrompt: "Click to browse specialists",
        successCriteria: ['User opens marketplace'],
        nextAction: 'check_completion',
        points: 10
      },
      {
        id: 'checklist_integrations',
        title: '🔌 Optional Integrations',
        content: "Finally, you can connect SkillOS to Claude, Cursor, or other tools. This is optional but powerful for seamless workflows.",
        targetElement: 'a[href="/connect-ide"]',
        actionPrompt: "Explore integrations (optional)",
        successCriteria: ['User views integrations or skips'],
        nextAction: 'wait_for_user',
        points: 5
      }
    ],
    completionCriteria: [
      'At least 2 checklist items completed',
      'User understands dashboard navigation'
    ],
    minimumScore: 20
  },

  MARKETPLACE_TOUR: {
    phase: 'MARKETPLACE_TOUR',
    title: 'Marketplace Navigation',
    description: 'Discover and search through available skills and specialists',
    steps: [
      {
        id: 'marketplace_welcome',
        title: '🎪 Welcome to the Marketplace!',
        content: "Amazing! You've found the heart of SkillOS - our marketplace of 53 expert specialists. Each card represents a domain expert ready to assist you.",
        actionPrompt: "Let me show you around",
        successCriteria: ['User is on marketplace page'],
        nextAction: 'wait_for_user',
        points: 5
      },
      {
        id: 'marketplace_search',
        title: '🔍 Discover Skills',
        content: "See the search bar? Try searching for something relevant to your work - like 'contract review', 'marketing strategy', or 'data analysis'. The search will find relevant specialists.",
        targetElement: '[role="searchbox"], input[type="search"]',
        actionPrompt: "Try searching for a skill you need",
        successCriteria: ['User performs search'],
        nextAction: 'check_completion',
        points: 10
      },
      {
        id: 'marketplace_filters',
        title: '🏷️ Use Filters',
        content: "Notice the filter options? You can narrow down by category, complexity level, or specialist type. This helps you find exactly the right expert for your task.",
        actionPrompt: "Try using a filter",
        successCriteria: ['User interacts with filters'],
        nextAction: 'wait_for_user',
        points: 5
      },
      {
        id: 'marketplace_select',
        title: '🎯 Choose a Specialist',
        content: "Great exploring! Now click on any specialist card that interests you. We'll use this to practice copying expert guidance in the next step.",
        actionPrompt: "Select a specialist to continue",
        successCriteria: ['User clicks on specialist card'],
        nextAction: 'check_completion',
        points: 10
      }
    ],
    completionCriteria: [
      'User has searched the marketplace',
      'User has selected a specialist'
    ],
    minimumScore: 25
  },

  SKILL_COPY: {
    phase: 'SKILL_COPY',
    title: 'Copy Expert Blueprints',
    description: 'Learn to copy and use expert guidance with AI assistants',
    steps: [
      {
        id: 'skill_copy_intro',
        title: '🎯 The Magic of Skill Copying',
        content: "This is where SkillOS shines! You're about to copy expert guidance that transforms any AI assistant into a domain specialist. No setup required - just copy and paste.",
        actionPrompt: "Let me show you how",
        successCriteria: ['User is on skill page'],
        nextAction: 'wait_for_user',
        points: 5
      },
      {
        id: 'skill_copy_button',
        title: '📋 Copy the Blueprint',
        content: "See that 'Copy Blueprint' or 'Copy Skill' button? Click it! This copies expert-crafted instructions that you can paste into ChatGPT, Claude, or any AI assistant.",
        targetElement: '[data-copy-skill], button:contains("Copy"), [aria-label*="copy" i]',
        actionPrompt: "Click to copy the skill blueprint",
        successCriteria: ['User successfully copies skill'],
        nextAction: 'check_completion',
        points: 15
      },
      {
        id: 'skill_copy_usage',
        title: '🤖 Use with Your AI',
        content: "Perfect! Now you have expert guidance in your clipboard. Open ChatGPT, Claude, or your preferred AI assistant and paste this. Watch how it transforms into a specialist!",
        actionPrompt: "Try it with your AI assistant",
        successCriteria: ['User understands the workflow'],
        nextAction: 'wait_for_user',
        points: 10
      },
      {
        id: 'skill_copy_mastery',
        title: '🏆 You\'re Getting It!',
        content: "Excellent! You've just learned the core SkillOS workflow: find expert → copy blueprint → paste into AI → get specialist assistance. This works with any of our 53 specialists!",
        successCriteria: ['User has completed first skill copy'],
        nextAction: 'auto_advance',
        points: 10
      }
    ],
    completionCriteria: [
      'User has successfully copied at least one skill',
      'User understands the copy-paste workflow'
    ],
    minimumScore: 35
  },

  CONNECTOR_SETUP: {
    phase: 'CONNECTOR_SETUP',
    title: 'Integrations & API Keys',
    description: 'Set up connections for advanced workflows and integrations',
    steps: [
      {
        id: 'connector_intro',
        title: '🔌 Power User Features',
        content: "Ready for the advanced stuff? SkillOS can integrate directly with your tools through API keys and connectors. This creates seamless workflows without copy-pasting.",
        actionPrompt: "Let's explore integrations",
        successCriteria: ['User is interested in integrations'],
        nextAction: 'wait_for_user',
        points: 5
      },
      {
        id: 'connector_api_keys',
        title: '🔑 API Key Management',
        content: "In the dashboard, you'll find 'API Keys' - this lets you connect SkillOS directly to Claude, GPT, and other services. It's optional but powerful for automation.",
        targetElement: 'a[href="/dashboard/api-keys"]',
        actionPrompt: "Check out API key options",
        successCriteria: ['User views API key section'],
        nextAction: 'check_completion',
        points: 10
      },
      {
        id: 'connector_types',
        title: '🧩 Available Connectors',
        content: "The 'Connectors' section shows all supported integrations - Cursor IDE, Claude Desktop, custom workflows, and more. Each connector streamlines your specific workflow.",
        targetElement: 'a[href="/connectors"]',
        actionPrompt: "Explore connector options",
        successCriteria: ['User browses connectors'],
        nextAction: 'wait_for_user',
        points: 10
      },
      {
        id: 'connector_optional',
        title: '✅ Your Choice',
        content: "Remember: integrations are optional! You can be highly productive with just the copy-paste workflow we learned. Set up connectors when you're ready for automation.",
        successCriteria: ['User understands integrations are optional'],
        nextAction: 'auto_advance',
        points: 5
      }
    ],
    completionCriteria: [
      'User has explored integration options',
      'User understands connector capabilities'
    ],
    minimumScore: 50
  },

  GRADUATION: {
    phase: 'GRADUATION',
    title: 'Congratulations!',
    description: 'Celebrate completion and transition to independent use',
    steps: [
      {
        id: 'graduation_celebration',
        title: '🎉 You Did It!',
        content: "Congratulations! You've mastered SkillOS fundamentals. You know how to find specialists, copy expert blueprints, and set up integrations. You're ready to work independently!",
        actionPrompt: "Celebrate with me!",
        successCriteria: ['User has completed all phases'],
        nextAction: 'wait_for_user',
        points: 20
      },
      {
        id: 'graduation_summary',
        title: '📚 What You\'ve Learned',
        content: "✅ Dashboard navigation\n✅ Specialist marketplace\n✅ Blueprint copying\n✅ AI assistant integration\n✅ Advanced connectors\n\nYou're now a confident SkillOS user!",
        successCriteria: ['User reviews accomplishments'],
        nextAction: 'auto_advance'
      },
      {
        id: 'graduation_next_steps',
        title: '🚀 What\'s Next?',
        content: "I'll minimize to a small '?' button in the corner. Click it anytime you need help! Keep exploring specialists, try different skills, and remember - every expert blueprint makes your AI smarter.",
        actionPrompt: "I'll be here when you need me",
        successCriteria: ['User understands post-graduation support'],
        nextAction: 'auto_advance'
      }
    ],
    completionCriteria: [
      'All previous phases completed',
      'Minimum competency score reached'
    ],
    minimumScore: 80
  }
};

/**
 * BuddyCurriculum class for managing lesson progression
 */
export class BuddyCurriculum {
  /**
   * Get all steps for a specific phase
   */
  static getPhaseSteps(phase: CurriculumPhase): LessonStep[] {
    return CURRICULUM[phase]?.steps || [];
  }

  /**
   * Get phase definition
   */
  static getPhase(phase: CurriculumPhase): CurriculumPhaseDefinition {
    return CURRICULUM[phase];
  }

  /**
   * Get specific lesson step
   */
  static getStep(phase: CurriculumPhase, stepIndex: number): LessonStep | null {
    const steps = this.getPhaseSteps(phase);
    return steps[stepIndex] || null;
  }

  /**
   * Get next phase in progression
   */
  static getNextPhase(currentPhase: CurriculumPhase): CurriculumPhase | null {
    const phases: CurriculumPhase[] = [
      'WELCOME',
      'DASHBOARD_CHECKLIST', 
      'MARKETPLACE_TOUR',
      'SKILL_COPY',
      'CONNECTOR_SETUP',
      'GRADUATION'
    ];

    const currentIndex = phases.indexOf(currentPhase);
    const nextIndex = currentIndex + 1;
    
    return nextIndex < phases.length ? phases[nextIndex] : null;
  }

  /**
   * Check if phase is completed based on criteria
   */
  static isPhaseCompleted(
    phase: CurriculumPhase, 
    completedSteps: number,
    userScore: number
  ): boolean {
    const phaseDefinition = CURRICULUM[phase];
    if (!phaseDefinition) return false;

    const requiredSteps = phaseDefinition.steps.length;
    const minScore = phaseDefinition.minimumScore || 0;
    
    return completedSteps >= requiredSteps && userScore >= minScore;
  }

  /**
   * Get curriculum progress overview
   */
  static getProgressOverview(
    currentPhase: CurriculumPhase,
    currentStep: number,
    userScore: number
  ): {
    currentPhase: CurriculumPhase;
    currentStep: number;
    totalPhases: number;
    phaseProgress: number;
    overallProgress: number;
    nextMilestone: string;
  } {
    const allPhases: CurriculumPhase[] = [
      'WELCOME',
      'DASHBOARD_CHECKLIST',
      'MARKETPLACE_TOUR', 
      'SKILL_COPY',
      'CONNECTOR_SETUP',
      'GRADUATION'
    ];

    const phaseIndex = allPhases.indexOf(currentPhase);
    const currentPhaseSteps = this.getPhaseSteps(currentPhase);
    const phaseProgress = currentPhaseSteps.length > 0 
      ? (currentStep + 1) / currentPhaseSteps.length * 100
      : 100;

    const overallProgress = phaseIndex >= 0 
      ? (phaseIndex + (currentStep + 1) / currentPhaseSteps.length) / allPhases.length * 100
      : 0;

    let nextMilestone = '';
    if (currentPhase === 'GRADUATION') {
      nextMilestone = 'Graduation complete!';
    } else {
      const remainingSteps = currentPhaseSteps.length - currentStep - 1;
      if (remainingSteps > 0) {
        nextMilestone = `${remainingSteps} step${remainingSteps > 1 ? 's' : ''} left in ${CURRICULUM[currentPhase].title}`;
      } else {
        const nextPhase = this.getNextPhase(currentPhase);
        nextMilestone = nextPhase ? `Ready for ${CURRICULUM[nextPhase].title}` : 'Ready to graduate!';
      }
    }

    return {
      currentPhase,
      currentStep,
      totalPhases: allPhases.length,
      phaseProgress: Math.round(phaseProgress),
      overallProgress: Math.round(overallProgress),
      nextMilestone
    };
  }

  /**
   * Get all curriculum phases in order
   */
  static getAllPhases(): CurriculumPhase[] {
    return [
      'WELCOME',
      'DASHBOARD_CHECKLIST',
      'MARKETPLACE_TOUR',
      'SKILL_COPY', 
      'CONNECTOR_SETUP',
      'GRADUATION'
    ];
  }

  /**
   * Validate if user is ready for specific phase
   */
  static canAccessPhase(
    phase: CurriculumPhase,
    userScore: number,
    completedPhases: CurriculumPhase[]
  ): boolean {
    const phaseDefinition = CURRICULUM[phase];
    const requiredScore = phaseDefinition.minimumScore || 0;

    // Check score requirement
    if (userScore < requiredScore) return false;

    // Check prerequisite phases
    const allPhases = this.getAllPhases();
    const phaseIndex = allPhases.indexOf(phase);
    
    for (let i = 0; i < phaseIndex; i++) {
      if (!completedPhases.includes(allPhases[i])) {
        return false;
      }
    }

    return true;
  }

  /**
   * Get personalized lesson content based on user context
   */
  static getPersonalizedContent(
    phase: CurriculumPhase,
    stepIndex: number,
    userContext?: {
      name?: string;
      previousExperience?: string[];
      currentPath?: string;
    }
  ): LessonStep | null {
    const step = this.getStep(phase, stepIndex);
    if (!step || !userContext) return step;

    // Clone step and personalize content
    const personalizedStep = { ...step };

    // Add user name if available
    if (userContext.name) {
      personalizedStep.content = personalizedStep.content.replace(
        /Hi there!/g,
        `Hi ${userContext.name.split(' ')[0]}!`
      );
    }

    // Adjust content based on current path
    if (userContext.currentPath) {
      // Add path-specific guidance if relevant
      if (userContext.currentPath.includes('/marketplace') && phase === 'MARKETPLACE_TOUR') {
        personalizedStep.content += " I can see you're already exploring - great initiative!";
      }
    }

    return personalizedStep;
  }
}