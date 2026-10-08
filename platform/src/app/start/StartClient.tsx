"use client";

import { useState } from "react";
import Link from "next/link";
import {
  Sparkle,
  CheckCircle,
  Copy,
  ArrowRight,
  ArrowSquareOut,
  Question,
  Lifebuoy,
  ShieldCheck,
  Lightning,
  FileText,
  MagnifyingGlass,
  ChartBar,
  CheckSquare,
  Robot,
  Sliders,
  PencilSimple,
  ClipboardText,
  DeviceMobile,
  Globe,
  Warning,
  Lightbulb,
} from "@phosphor-icons/react";
import styles from "./Start.module.css";

interface GoalOption {
  id: string;
  icon: React.ReactNode;
  title: string;
  description: string;
  recommendedSkill: string;
  sampleTask: string;
  promptTemplate: string;
  whatHappened: string;
}

const GOALS: GoalOption[] = [
  {
    id: "write",
    icon: <PencilSimple size={24} />,
    title: "Draft or Write Something",
    description: "Write executive summaries, client proposals, policy drafts, or professional agreements.",
    recommendedSkill: "Legal Specialist / Software Architect",
    sampleTask: "Draft a clean data protection agreement for a client project.",
    promptTemplate: `You are acting with the standard of a SkillOS Senior Specialist.

TASK:
Draft a professional, clear document for: [Describe what you need, e.g. a Non-Disclosure Agreement or Project Proposal].

REQUIREMENTS:
1. State the key terms clearly without confusing jargon.
2. Highlight any potential risks or decisions I need to make.
3. Review your draft against industry standards before giving the final version.`,
    whatHappened: "SkillOS gave your AI a structured 3-part framework so it didn't just generate generic text, but actively checked for clarity, business risk, and real-world compliance.",
  },
  {
    id: "research",
    icon: <MagnifyingGlass size={24} />,
    title: "Research with Verified Facts",
    description: "Look up market trends, regulatory rules, or technical questions with real citations.",
    recommendedSkill: "Answer Studio (Fact-Checked Research)",
    sampleTask: "Find the latest compliance rules for AI tools in European companies.",
    promptTemplate: `You are acting with the standard of a SkillOS Research Specialist.

TOPIC TO RESEARCH:
[Describe your question, e.g. What are the key AI compliance requirements under the EU AI Act for 2026?]

RULES:
1. Provide concrete facts and cite specific sources or regulatory articles.
2. Separate what is known for sure from what is estimated.
3. Highlight the 3 most important actions my team should take today.`,
    whatHappened: "Instead of hallucinating plausible-sounding answers, the AI structured the output into proven facts, confidence levels, and immediate next steps.",
  },
  {
    id: "analyze",
    icon: <ChartBar size={24} />,
    title: "Analyze & Evaluate Information",
    description: "Break down financial numbers, evaluate business models, or compare competing options.",
    recommendedSkill: "Finance Specialist / Systems Thinker",
    sampleTask: "Evaluate our Q3 budget allocation and identify cost-saving opportunities.",
    promptTemplate: `You are acting with the standard of a SkillOS Strategic Analyst.

DATA OR SITUATION:
[Paste your numbers, budget summary, or project options here]

GOAL:
Analyze this situation and provide:
1. The top 3 strengths and top 3 vulnerabilities.
2. The trade-offs between my options (what I gain vs what I lose).
3. A clear recommendation for what to do first.`,
    whatHappened: "The AI followed a rigorous trade-off matrix rather than giving you vague advice, helping you make a defensible business decision.",
  },
  {
    id: "review",
    icon: <Lightning size={24} />,
    title: "Review or Improve Existing Work",
    description: "Catch hidden mistakes, audit compliance, or polish a document before sending it.",
    recommendedSkill: "Quality Auditor / Cybersecurity Specialist",
    sampleTask: "Review an email to our executive board or a technical specification for hidden gaps.",
    promptTemplate: `You are acting with the standard of a SkillOS Quality Reviewer.

CONTENT TO REVIEW:
[Paste your draft, proposal, or email here]

REVIEW CHECKLIST:
1. Tone & Clarity: Is anything confusing or easily misunderstood?
2. Risks & Blindspots: What questions will a tough reviewer ask?
3. Polish: Provide a revised version that fixes any weaknesses.`,
    whatHappened: "The AI performed an adversarial pre-mortem on your work, catching mistakes before your boss, client, or auditor sees them.",
  },
  {
    id: "specialist",
    icon: <Robot size={24} />,
    title: "Turn Your AI into a Domain Specialist",
    description: "Equip your AI assistant with verified professional operating procedures from 53 fields.",
    recommendedSkill: "53 Canonical Registry Skills (Healthcare, Legal, Engineering, Finance)",
    sampleTask: "Activate full Senior Specialist mode for your current project.",
    promptTemplate: `You are operating as a SkillOS Governed Specialist.

DOMAINS AVAILABLE: Healthcare, Fintech, Legal, Software Architecture, Cybersecurity, Agriculture, and more.

OPERATING PRINCIPLES:
1. Identify the real underlying problem before writing solutions.
2. Follow domain safety and ethical standards.
3. Never guess without stating your confidence calibration.
4. Verify your own output against quality gates before finishing.

Ready. What task shall we tackle?`,
    whatHappened: "Your AI assistant adopted the 13 required components of the Skill Definition Standard (SDS), behaving like an experienced senior colleague rather than a generic chatbot.",
  },
];

export function StartClient(): React.JSX.Element {
  const [currentStep, setCurrentStep] = useState<number>(1);
  const [selectedGoal, setSelectedGoal] = useState<GoalOption>(GOALS[0]);
  const [copiedPrompt, setCopiedPrompt] = useState<boolean>(false);
  const [showDiagnosticModal, setShowDiagnosticModal] = useState<boolean>(false);
  const [diagnosticCopied, setDiagnosticCopied] = useState<boolean>(false);

  const handleCopyPrompt = async () => {
    try {
      await navigator.clipboard.writeText(selectedGoal.promptTemplate);
      setCopiedPrompt(true);
      setTimeout(() => setCopiedPrompt(false), 2500);
      if (currentStep < 5) {
        setCurrentStep(4);
      }
    } catch {
      // Fallback
    }
  };

  const handleCopyDiagnostics = async () => {
    const diagnosticInfo = `SkillOS User Diagnostic Report
Timestamp: ${new Date().toISOString()}
Selected Goal: ${selectedGoal.title}
Browser: ${typeof navigator !== "undefined" ? navigator.userAgent : "Unknown"}
Screen Width: ${typeof window !== "undefined" ? window.innerWidth : "Unknown"}px
Platform Status: Operational`;

    try {
      await navigator.clipboard.writeText(diagnosticInfo);
      setDiagnosticCopied(true);
      setTimeout(() => setDiagnosticCopied(false), 2500);
    } catch {
      // Fallback
    }
  };

  return (
    <div className={styles.page}>
      {/* ── Header ─────────────────────────────────────────── */}
      <section className={styles.hero}>
        <div className="container">
          <div className={styles.eyebrow}>
            <Sparkle size={14} weight="fill" /> For Any AI Assistant (ChatGPT, Claude, Cursor, Local)
          </div>
          <h1 className={styles.title}>
            Get useful work done with AI — <em>without the guesswork.</em>
          </h1>
          <p className={styles.subtitle}>
            SkillOS turns any AI assistant into a senior domain specialist. No technical setup, no APIs, and no coding required.
            Pick what you want to do below, copy the expert instructions, and get immediate results.
          </p>

          {/* Stepper */}
          <div className={styles.stepper} role="tablist" aria-label="Getting started steps">
            <button
              type="button"
              className={`${styles.stepPill} ${currentStep === 1 ? styles.stepPillActive : styles.stepPillCompleted}`}
              onClick={() => setCurrentStep(1)}
            >
              1. Welcome
            </button>
            <button
              type="button"
              className={`${styles.stepPill} ${currentStep === 2 ? styles.stepPillActive : currentStep > 2 ? styles.stepPillCompleted : ""}`}
              onClick={() => setCurrentStep(2)}
            >
              2. Your Goal
            </button>
            <button
              type="button"
              className={`${styles.stepPill} ${currentStep === 3 ? styles.stepPillActive : currentStep > 3 ? styles.stepPillCompleted : ""}`}
              onClick={() => setCurrentStep(3)}
            >
              3. Quick Setup
            </button>
            <button
              type="button"
              className={`${styles.stepPill} ${currentStep === 4 ? styles.stepPillActive : currentStep > 4 ? styles.stepPillCompleted : ""}`}
              onClick={() => setCurrentStep(4)}
            >
              4. Try Your First Task
            </button>
            <button
              type="button"
              className={`${styles.stepPill} ${currentStep === 5 ? styles.stepPillActive : styles.stepPillCompleted}`}
              onClick={() => setCurrentStep(5)}
            >
              5. How It Works & Help
            </button>
          </div>
        </div>
      </section>

      {/* ── Main Step Content ─────────────────────────────── */}
      <div className="container">
        {/* STEP 1: WELCOME & WHAT CAN SKILLOS DO */}
        {currentStep === 1 && (
          <section className={styles.contentSection} aria-labelledby="welcome-heading">
            <h2 id="welcome-heading" className={styles.title} style={{ fontSize: "1.75rem" }}>
              What can SkillOS do for you?
            </h2>
            <p className={styles.subtitle}>
              Standard AI chatbots often write vague, generic answers that sound confident but miss important details.
              SkillOS fixes this by giving your AI <strong>expert operating blueprints</strong>.
            </p>

            <div className={styles.cardGrid}>
              <div className={styles.goalCard}>
                <div className={styles.goalIcon}>
                  <ClipboardText size={20} />
                </div>
                <div className={styles.goalTitle}>Stop Rewriting Prompts</div>
                <p className={styles.goalDesc}>
                  Never spend 20 minutes tweaking prompts again. Use pre-tested blueprints built by domain experts.
                </p>
              </div>
              <div className={styles.goalCard}>
                <div className={styles.goalIcon}>
                  <ShieldCheck size={20} />
                </div>
                <div className={styles.goalTitle}>Catch Hidden Mistakes</div>
                <p className={styles.goalDesc}>
                  Every SkillOS blueprint includes quality checks and a &ldquo;Failure Mode Library&rdquo; to prevent costly errors.
                </p>
              </div>
              <div className={styles.goalCard}>
                <div className={styles.goalIcon}>
                  <DeviceMobile size={20} />
                </div>
                <div className={styles.goalTitle}>Works Everywhere You Work</div>
                <p className={styles.goalDesc}>
                  Use directly inside ChatGPT, Claude, your phone browser, or on our web platform.
                </p>
              </div>
            </div>

            <div className={styles.buttonRow}>
              <button
                type="button"
                className={styles.copyButton}
                onClick={() => setCurrentStep(2)}
              >
                Choose what you want to accomplish <ArrowRight size={16} />
              </button>
            </div>
          </section>
        )}

        {/* STEP 2: UNDERSTAND USER GOAL */}
        {currentStep === 2 && (
          <section className={styles.contentSection} aria-labelledby="goals-heading">
            <h2 id="goals-heading" className={styles.title} style={{ fontSize: "1.75rem" }}>
              What would you like to accomplish today?
            </h2>
            <p className={styles.subtitle}>
              Pick the task that matches your work right now. We will give you the exact blueprint to do it.
            </p>

            <div className={styles.cardGrid}>
              {GOALS.map((goal) => {
                const isSelected = selectedGoal.id === goal.id;
                return (
                  <button
                    key={goal.id}
                    type="button"
                    className={`${styles.goalCard} ${isSelected ? styles.goalCardSelected : ""}`}
                    onClick={() => {
                      setSelectedGoal(goal);
                      setCurrentStep(3);
                    }}
                  >
                    <div className={styles.goalIcon}>{goal.icon}</div>
                    <div className={styles.goalTitle}>{goal.title}</div>
                    <p className={styles.goalDesc}>{goal.description}</p>
                  </button>
                );
              })}
            </div>
          </section>
        )}

        {/* STEP 3: GUIDED SETUP */}
        {currentStep === 3 && (
          <section className={styles.contentSection} aria-labelledby="setup-heading">
            <h2 id="setup-heading" className={styles.title} style={{ fontSize: "1.75rem" }}>
              How would you like to run this?
            </h2>
            <p className={styles.subtitle}>
              Choose the easiest way for you. You don&apos;t need to install anything.
            </p>

            <div className={styles.cardGrid}>
              <div className={`${styles.goalCard} ${styles.goalCardSelected}`}>
                <div className={styles.goalIcon}>
                  <Lightning size={20} />
                </div>
                <div className={styles.goalTitle}>Option 1: Use in your AI Assistant</div>
                <p className={styles.goalDesc}>
                  <strong>Fastest (10 seconds):</strong> We format the expert blueprint for you. Just click Copy, paste it into ChatGPT, Claude, or your preferred AI, and start working.
                </p>
                <div style={{ marginTop: "auto", paddingTop: "var(--space-4)" }}>
                  <button
                    type="button"
                    className={styles.copyButton}
                    onClick={() => setCurrentStep(4)}
                  >
                    Continue with AI Assistant <ArrowRight size={14} />
                  </button>
                </div>
              </div>

              <div className={styles.goalCard}>
                <div className={styles.goalIcon}>
                  <Globe size={20} />
                </div>
                <div className={styles.goalTitle}>Option 2: Use Inside SkillOS Web</div>
                <p className={styles.goalDesc}>
                  Use our built-in <strong>Answer Studio</strong> right here in your browser to research facts with source links.
                </p>
                <div style={{ marginTop: "auto", paddingTop: "var(--space-4)" }}>
                  <Link href="/answers" className={styles.secondaryButton}>
                    Open Answer Studio <ArrowSquareOut size={14} />
                  </Link>
                </div>
              </div>
            </div>

            <div style={{ marginTop: "var(--space-8)", padding: "var(--space-4)", background: "var(--surface-2)", borderRadius: "var(--radius-md)" }}>
              <p style={{ margin: 0, fontSize: "var(--text-xs)", color: "var(--text-secondary)" }}>
                <Lightbulb size={16} style={{ verticalAlign: "middle", marginRight: 4, color: "var(--accent)" }} /> <strong>Are you a software engineer?</strong> If you want to connect SkillOS directly into Cursor, VS Code, or terminal tools,{" "}
                <Link href="/connect-ide" style={{ color: "var(--accent)", textDecoration: "underline" }}>
                  view our developer setup guide
                </Link>.
              </p>
            </div>
          </section>
        )}

        {/* STEP 4: FIRST TASK */}
        {currentStep === 4 && (
          <section className={styles.contentSection} aria-labelledby="task-heading">
            <h2 id="task-heading" className={styles.title} style={{ fontSize: "1.75rem" }}>
              Your Ready-to-Use Blueprint: {selectedGoal.title}
            </h2>
            <p className={styles.subtitle}>
              Follow these simple steps to get your first result in your AI assistant right now:
            </p>

            <div className={styles.actionPanel}>
              <div className={styles.panelHeader}>
                <span className={styles.panelTitle}>1. Copy the Blueprint Below</span>
                <span style={{ fontSize: "var(--text-xs)", color: "var(--text-tertiary)" }}>Ready for ChatGPT / Claude</span>
              </div>

              <div className={styles.instructionBox}>
                {selectedGoal.promptTemplate}
              </div>

              <div className={styles.buttonRow}>
                <button
                  type="button"
                  className={styles.copyButton}
                  onClick={handleCopyPrompt}
                >
                  {copiedPrompt ? (
                    <>
                      <CheckCircle size={18} weight="fill" /> Copied to Clipboard!
                    </>
                  ) : (
                    <>
                      <Copy size={18} /> Click to Copy Blueprint
                    </>
                  )}
                </button>

                <a
                  href="https://chatgpt.com"
                  target="_blank"
                  rel="noopener noreferrer"
                  className={styles.secondaryButton}
                >
                  2. Open ChatGPT <ArrowSquareOut size={16} />
                </a>

                <a
                  href="https://claude.ai"
                  target="_blank"
                  rel="noopener noreferrer"
                  className={styles.secondaryButton}
                >
                  Open Claude <ArrowSquareOut size={16} />
                </a>

                <button
                  type="button"
                  className={styles.secondaryButton}
                  onClick={() => setCurrentStep(5)}
                >
                  3. See What Happens Next <ArrowRight size={16} />
                </button>
              </div>
            </div>

            <div className={styles.explanationBanner}>
              <div className={styles.explanationTitle}>
                <CheckCircle size={16} weight="fill" /> Example to try right now
              </div>
              <p className={styles.explanationText}>
                &ldquo;{selectedGoal.sampleTask}&rdquo;
              </p>
            </div>
          </section>
        )}

        {/* STEP 5: EXPLAIN BENEFIT & HELP */}
        {currentStep === 5 && (
          <section className={styles.contentSection} aria-labelledby="explain-heading">
            <h2 id="explain-heading" className={styles.title} style={{ fontSize: "1.75rem" }}>
              What just happened?
            </h2>
            <p className={styles.subtitle}>
              Here is how SkillOS helps you get better results than standard prompting:
            </p>

            <div className={styles.actionPanel}>
              <h3 style={{ fontSize: "var(--text-lg)", color: "var(--text-primary)", marginBottom: "var(--space-2)" }}>
                The SkillOS Advantage
              </h3>
              <p style={{ color: "var(--text-secondary)", lineHeight: 1.6 }}>
                {selectedGoal.whatHappened}
              </p>

              <div className={styles.buttonRow} style={{ marginTop: "var(--space-6)" }}>
                <Link href="/marketplace" className={styles.copyButton}>
                  Browse All 53 Expert Blueprints <ArrowRight size={16} />
                </Link>
                <button
                  type="button"
                  className={styles.secondaryButton}
                  onClick={() => setCurrentStep(2)}
                >
                  Try Another Goal
                </button>
              </div>
            </div>

            {/* Help & Recovery Section */}
            <div className={styles.helpDrawer}>
              <div className={styles.helpTitle}>
                <Question size={20} style={{ verticalAlign: "middle", marginRight: 8, color: "var(--accent)" }} />
                Help & Recovery: What to do if something isn&apos;t right
              </div>

              <div className={styles.faqItem}>
                <div className={styles.faqQuestion}>What if my AI gives an answer that is too brief?</div>
                <p className={styles.faqAnswer}>
                  Simply reply: <em>&ldquo;Please expand on step 2 and walk me through the specific decisions I need to make.&rdquo;</em> Because the SkillOS blueprint is already active, your AI will automatically provide structured professional depth.
                </p>
              </div>

              <div className={styles.faqItem}>
                <div className={styles.faqQuestion}>Can I save my favorite blueprints?</div>
                <p className={styles.faqAnswer}>
                  Yes! You can bookmark any skill from our <Link href="/marketplace" style={{ color: "var(--accent)" }}>Marketplace</Link> or add it to your AI&apos;s custom instructions / system prompt.
                </p>
              </div>

              <div className={styles.faqItem}>
                <div className={styles.faqQuestion}>Something isn&apos;t working or you need human help?</div>
                <p className={styles.faqAnswer}>
                  We are here to help. You can contact our support team directly without needing to understand technical error codes.
                </p>
                <div style={{ marginTop: "var(--space-3)", display: "flex", gap: "var(--space-3)", flexWrap: "wrap" }}>
                  <button
                    type="button"
                    onClick={handleCopyDiagnostics}
                    className={styles.secondaryButton}
                    style={{ fontSize: "var(--text-xs)", minHeight: 36, padding: "6px 12px" }}
                  >
                    {diagnosticCopied ? "✓ Diagnostic Info Copied!" : (
                      <>
                        <ClipboardText size={14} style={{ marginRight: 4 }} />
                        Copy Diagnostic Info for Support
                      </>
                    )}
                  </button>
                  <Link
                    href="/contact"
                    className={styles.secondaryButton}
                    style={{ fontSize: "var(--text-xs)", minHeight: 36, padding: "6px 12px" }}
                  >
                    Contact Support Team →
                  </Link>
                </div>
              </div>
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
