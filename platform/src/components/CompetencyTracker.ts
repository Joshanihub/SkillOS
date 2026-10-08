/**
 * CompetencyTracker - Scoring logic and localStorage persistence for buddy system
 * Tracks user competency across platform features with defined scoring rules
 */

const STORAGE_KEY = 'skillos_buddy_competency';

export interface CompetencyScore {
  total: number;
  checklistItems: number;
  pageVisits: number;
  skillCopies: number;
  inactivityPenalties: number;
  checklistComplete: boolean;
  lastUpdated: string;
}

interface CompetencyData {
  score: CompetencyScore;
  milestones: string[];
  visitedPages: string[];
  checklistProgress: {
    apiKeyCreated: boolean;
    registryOpened: boolean;
    skillActivated: boolean;
  };
  firstSkillCopy: string | null;
  inactivityEvents: number;
}

// Scoring constants as defined in requirements
const SCORING = {
  CHECKLIST_ITEM: 10,
  PAGE_VISIT: 5,
  FIRST_SKILL_COPY: 15,
  INACTIVITY_PENALTY: -5
} as const;

/**
 * CompetencyTracker class with static methods for global access
 */
export class CompetencyTracker {
  private static data: CompetencyData | null = null;

  /**
   * Initialize tracker and load existing data
   */
  private static initialize(): void {
    if (typeof window === 'undefined') return;
    
    if (this.data === null) {
      const stored = localStorage.getItem(STORAGE_KEY);
      if (stored) {
        try {
          this.data = JSON.parse(stored);
        } catch {
          this.data = this.createDefaultData();
        }
      } else {
        this.data = this.createDefaultData();
      }
    }
  }

  /**
   * Create default competency data structure
   */
  private static createDefaultData(): CompetencyData {
    return {
      score: {
        total: 0,
        checklistItems: 0,
        pageVisits: 0,
        skillCopies: 0,
        inactivityPenalties: 0,
        checklistComplete: false,
        lastUpdated: new Date().toISOString()
      },
      milestones: [],
      visitedPages: [],
      checklistProgress: {
        apiKeyCreated: false,
        registryOpened: false,
        skillActivated: false
      },
      firstSkillCopy: null,
      inactivityEvents: 0
    };
  }

  /**
   * Calculate total score based on current data
   */
  private static calculateScore(): CompetencyScore {
    this.initialize();
    if (!this.data) return this.createDefaultData().score;

    const checklistItems = Object.values(this.data.checklistProgress).filter(Boolean).length;
    const checklistScore = checklistItems * SCORING.CHECKLIST_ITEM;
    
    const pageVisitScore = Math.min(this.data.visitedPages.length * SCORING.PAGE_VISIT, 50); // Cap at 10 pages
    
    const skillCopyScore = this.data.firstSkillCopy ? SCORING.FIRST_SKILL_COPY : 0;
    
    const inactivityScore = this.data.inactivityEvents * SCORING.INACTIVITY_PENALTY;
    
    const total = Math.max(0, checklistScore + pageVisitScore + skillCopyScore + inactivityScore);
    
    const checklistComplete = checklistItems === 3;

    return {
      total,
      checklistItems: checklistScore,
      pageVisits: pageVisitScore,
      skillCopies: skillCopyScore,
      inactivityPenalties: inactivityScore,
      checklistComplete,
      lastUpdated: new Date().toISOString()
    };
  }

  /**
   * Save data to localStorage
   */
  private static saveData(): void {
    if (typeof window === 'undefined' || !this.data) return;
    
    this.data.score = this.calculateScore();
    
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.data));
    } catch (error) {
      console.warn('Failed to save competency data:', error);
    }
  }

  /**
   * Get current competency score
   */
  static getScore(): CompetencyScore {
    this.initialize();
    return this.calculateScore();
  }

  /**
   * Record checklist item completion
   */
  static recordChecklistItem(item: 'apiKeyCreated' | 'registryOpened' | 'skillActivated'): void {
    this.initialize();
    if (!this.data) return;

    if (!this.data.checklistProgress[item]) {
      this.data.checklistProgress[item] = true;
      this.data.milestones.push(`checklist_${item}_${Date.now()}`);
      this.saveData();
    }
  }

  /**
   * Record page visit for scoring
   */
  static recordPageVisit(path: string): void {
    this.initialize();
    if (!this.data) return;

    // Only count unique pages and limit tracking to relevant pages
    const relevantPages = ['/dashboard', '/marketplace', '/skills', '/start', '/connectors', '/api-keys'];
    const normalizedPath = path.split('?')[0]; // Remove query parameters
    
    if (relevantPages.some(p => normalizedPath.includes(p)) && !this.data.visitedPages.includes(normalizedPath)) {
      this.data.visitedPages.push(normalizedPath);
      this.data.milestones.push(`page_visit_${normalizedPath.replace(/\//g, '_')}_${Date.now()}`);
      this.saveData();
    }
  }

  /**
   * Record first skill copy event
   */
  static recordFirstSkillCopy(skillId?: string): void {
    this.initialize();
    if (!this.data) return;

    if (!this.data.firstSkillCopy) {
      this.data.firstSkillCopy = skillId || `skill_${Date.now()}`;
      this.data.milestones.push(`first_skill_copy_${Date.now()}`);
      this.saveData();
    }
  }

  /**
   * Record user inactivity (ignoring buddy for >60s)
   */
  static recordInactivity(): void {
    this.initialize();
    if (!this.data) return;

    this.data.inactivityEvents++;
    this.data.milestones.push(`inactivity_${Date.now()}`);
    this.saveData();
  }

  /**
   * Record milestone completion (generic)
   */
  static recordMilestone(milestone: string): void {
    this.initialize();
    if (!this.data) return;

    if (!this.data.milestones.includes(milestone)) {
      this.data.milestones.push(milestone);
      this.saveData();
    }
  }

  /**
   * Get all recorded milestones
   */
  static getMilestones(): string[] {
    this.initialize();
    return this.data?.milestones || [];
  }

  /**
   * Check if user has graduated (≥80 score AND all checklist complete)
   */
  static hasGraduated(): boolean {
    const score = this.getScore();
    return score.total >= 80 && score.checklistComplete;
  }

  /**
   * Get detailed competency data for debugging
   */
  static getDetailedData(): CompetencyData | null {
    this.initialize();
    return this.data ? { ...this.data, score: this.calculateScore() } : null;
  }

  /**
   * Reset all competency data (for testing/debugging)
   */
  static reset(): void {
    if (typeof window === 'undefined') return;
    
    localStorage.removeItem(STORAGE_KEY);
    this.data = null;
    this.initialize();
  }

  /**
   * Import external checklist progress (from server)
   */
  static syncChecklistProgress(progress: {
    apiKeyCreated: boolean;
    registryOpened: boolean;
    skillActivated: boolean;
  }): void {
    this.initialize();
    if (!this.data) return;

    let hasChanges = false;

    // Update each item if it's newly completed
    Object.entries(progress).forEach(([key, value]) => {
      const typedKey = key as keyof typeof progress;
      if (value && !this.data!.checklistProgress[typedKey]) {
        this.data!.checklistProgress[typedKey] = value;
        this.data!.milestones.push(`checklist_${key}_synced_${Date.now()}`);
        hasChanges = true;
      }
    });

    if (hasChanges) {
      this.saveData();
    }
  }

  /**
   * Get progress summary for UI display
   */
  static getProgressSummary(): {
    score: number;
    percentage: number;
    nextMilestone: string;
    isGraduated: boolean;
  } {
    const score = this.getScore();
    const percentage = Math.min((score.total / 80) * 100, 100);
    
    let nextMilestone = '';
    if (!score.checklistComplete) {
      const remaining = 3 - Object.values(this.data?.checklistProgress || {}).filter(Boolean).length;
      nextMilestone = `Complete ${remaining} more checklist item${remaining > 1 ? 's' : ''}`;
    } else if (score.total < 80) {
      const needed = 80 - score.total;
      nextMilestone = `Earn ${needed} more points to graduate`;
    } else {
      nextMilestone = 'Ready to graduate!';
    }

    return {
      score: score.total,
      percentage,
      nextMilestone,
      isGraduated: this.hasGraduated()
    };
  }

  /**
   * Track interaction to reset inactivity timer
   */
  static recordInteraction(): void {
    // This method can be called frequently without localStorage writes
    // The actual inactivity tracking is handled by TeachingFlowManager
  }
}

// Export singleton instance methods
export const competencyTracker = CompetencyTracker;