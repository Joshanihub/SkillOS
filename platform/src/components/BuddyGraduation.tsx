"use client";

import { useState, useEffect, useCallback } from "react";
import { Question, Sparkle, CheckCircle, Trophy, Rocket } from "@phosphor-icons/react";
import { createConfettiEffect, addCelebrationAnimation } from "./BuddyAnimations";
import { CompetencyTracker } from "./CompetencyTracker";
import styles from "./BuddyGraduation.module.css";

interface BuddyGraduationProps {
  onGraduationComplete: () => void;
  onMinimize: () => void;
  isVisible: boolean;
}

export function BuddyGraduation({
  onGraduationComplete,
  onMinimize,
  isVisible
}: BuddyGraduationProps) {
  const [ceremonyPhase, setCeremonyPhase] = useState<'celebration' | 'speech' | 'completion'>('celebration');
  const [isMinimized, setIsMinimized] = useState(false);
  const [showConfetti, setShowConfetti] = useState(false);

  useEffect(() => {
    if (isVisible && ceremonyPhase === 'celebration') {
      // Start celebration effects
      setShowConfetti(true);

      // Create confetti effect
      const container = document.body;
      createConfettiEffect(container, {
        count: 80,
        colors: ['#4ade80', '#60a5fa', '#f472b6', '#fbbf24', '#a78bfa', '#ff6b6b'],
        size: { min: 6, max: 12 },
        velocity: { min: 150, max: 400 },
        duration: 4000
      });

      // Transition to speech phase
      const timer = setTimeout(() => {
        setCeremonyPhase('speech');
        setShowConfetti(false);
      }, 3000);

      return () => clearTimeout(timer);
    }
  }, [isVisible, ceremonyPhase]);

  const handleContinue = useCallback(() => {
    if (ceremonyPhase === 'speech') {
      setCeremonyPhase('completion');
    } else if (ceremonyPhase === 'completion') {
      onGraduationComplete();
      handleMinimize();
    }
  }, [ceremonyPhase, onGraduationComplete]);

  const handleMinimize = useCallback(() => {
    setIsMinimized(true);
    onMinimize();
  }, [onMinimize]);

  const handleReSummon = useCallback(() => {
    setIsMinimized(false);
    setCeremonyPhase('speech'); // Skip celebration on re-summon
  }, []);

  if (isMinimized) {
    return (
      <button
        className={styles.minimizedButton}
        onClick={handleReSummon}
        aria-label="Summon SkillOS buddy for help"
        title="Need help? Click to bring back your SkillOS buddy!"
      >
        <Question size={16} weight="bold" />
      </button>
    );
  }

  if (!isVisible) return null;

  return (
    <>
      {/* Celebration Overlay */}
      <div className={styles.graduationOverlay} role="dialog" aria-modal="true">
        <div className={styles.ceremonyContainer}>
          {ceremonyPhase === 'celebration' && (
            <div className={styles.celebrationPhase}>
              <div className={styles.celebrationIcon}>
                <Trophy size={64} weight="fill" />
              </div>
              <h1 className={styles.celebrationTitle}>🎉 Congratulations!</h1>
              <p className={styles.celebrationSubtitle}>
                You've mastered SkillOS fundamentals!
              </p>
            </div>
          )}

          {ceremonyPhase === 'speech' && (
            <div className={styles.speechPhase}>
              <div className={styles.buddyAvatar}>
                <Sparkle size={32} weight="fill" />
              </div>
              <div className={styles.speechBubble}>
                <h2>🎯 Amazing work!</h2>
                <p>
                  You've successfully learned how to navigate the dashboard, explore specialists,
                  copy expert blueprints, and set up integrations. You're now ready to work
                  independently with SkillOS!
                </p>
                <div className={styles.achievementsList}>
                  <div className={styles.achievement}>
                    <CheckCircle size={16} weight="fill" />
                    <span>Dashboard navigation mastered</span>
                  </div>
                  <div className={styles.achievement}>
                    <CheckCircle size={16} weight="fill" />
                    <span>Marketplace exploration completed</span>
                  </div>
                  <div className={styles.achievement}>
                    <CheckCircle size={16} weight="fill" />
                    <span>Skill copying workflow learned</span>
                  </div>
                  <div className={styles.achievement}>
                    <CheckCircle size={16} weight="fill" />
                    <span>Integration options explored</span>
                  </div>
                </div>
                <button
                  className={styles.continueButton}
                  onClick={handleContinue}
                >
                  Continue
                </button>
              </div>
            </div>
          )}

          {ceremonyPhase === 'completion' && (
            <div className={styles.completionPhase}>
              <div className={styles.buddyAvatar}>
                <Sparkle size={32} weight="fill" />
              </div>
              <div className={styles.speechBubble}>
                <h2><Rocket size={24} className="inline mr-2" />Ready for Independent Work!</h2>
                <p>
                  I'll minimize to a small "?" button in the corner. Click it anytime you need
                  help or want to review what we've learned together.
                </p>
                <p>
                  Keep exploring specialists, try different skills, and remember - every expert
                  blueprint makes your AI assistant smarter and more capable!
                </p>
                <div className={styles.completionStats}>
                  <div className={styles.statItem}>
                    <span className={styles.statNumber}>{CompetencyTracker.getScore().total}</span>
                    <span className={styles.statLabel}>Final Score</span>
                  </div>
                  <div className={styles.statItem}>
                    <span className={styles.statNumber}>53</span>
                    <span className={styles.statLabel}>Specialists Available</span>
                  </div>
                  <div className={styles.statItem}>
                    <span className={styles.statNumber}>100%</span>
                    <span className={styles.statLabel}>Training Complete</span>
                  </div>
                </div>
                <div className={styles.completionActions}>
                  <button
                    className={styles.minimizeButton}
                    onClick={handleContinue}
                  >
                    <Question size={16} />
                    Minimize to Corner
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Confetti Container */}
      {showConfetti && (
        <div
          className={styles.confettiContainer}
          aria-hidden="true"
          role="presentation"
        />
      )}
    </>
  );
}

// Graduation ceremony with celebration animation
export function GraduationCelebration({
  competencyScore,
  onComplete
}: {
  competencyScore: number;
  onComplete: () => void;
}) {
  const [animationPhase, setAnimationPhase] = useState<'intro' | 'stats' | 'finale'>('intro');

  useEffect(() => {
    const element = document.querySelector('[data-graduation-ceremony]') as HTMLElement;
    if (element) {
      addCelebrationAnimation(element, {
        duration: 1000,
        onComplete: () => {
          setTimeout(() => setAnimationPhase('stats'), 500);
        }
      });
    }

    // Auto-progress through phases
    const timer1 = setTimeout(() => setAnimationPhase('stats'), 2000);
    const timer2 = setTimeout(() => setAnimationPhase('finale'), 4000);
    const timer3 = setTimeout(() => onComplete(), 6000);

    return () => {
      clearTimeout(timer1);
      clearTimeout(timer2);
      clearTimeout(timer3);
    };
  }, [onComplete]);

  return (
    <div className={styles.celebrationContainer} data-graduation-ceremony>
      {animationPhase === 'intro' && (
        <div className={styles.introAnimation}>
          <Trophy size={80} weight="fill" className={styles.trophy} />
          <h1>Graduation Complete!</h1>
        </div>
      )}

      {animationPhase === 'stats' && (
        <div className={styles.statsAnimation}>
          <div className={styles.scoreReveal}>
            <span className={styles.finalScore}>{competencyScore}</span>
            <span className={styles.scoreLabel}>Final Competency Score</span>
          </div>
          <div className={styles.badgeEarned}>
            <Sparkle size={24} weight="fill" />
            <span>SkillOS Expert Badge Earned</span>
          </div>
        </div>
      )}

      {animationPhase === 'finale' && (
        <div className={styles.finaleAnimation}>
          <p>You're now ready to work independently!</p>
          <div className={styles.sparkles}>
            {[...Array(6)].map((_, i) => (
              <Sparkle
                key={i}
                size={20}
                weight="fill"
                className={styles.sparkle}
                style={{ animationDelay: `${i * 0.2}s` }}
              />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

export default BuddyGraduation;