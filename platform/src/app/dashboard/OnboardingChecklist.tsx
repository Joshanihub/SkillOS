"use client";

import Link from "next/link";
import { useState } from "react";
import { CheckCircle, CircleNotch, Circle, X } from "@phosphor-icons/react";
import styles from "./Dashboard.module.css";

interface OnboardingChecklistProps {
  apiKeyCreated: boolean;
  registryOpened: boolean;
  skillActivated: boolean;
}

export function OnboardingChecklist({ apiKeyCreated, registryOpened, skillActivated }: OnboardingChecklistProps): React.JSX.Element | null {
  const [dismissed, setDismissed] = useState(false);
  const [recordingRegistry, setRecordingRegistry] = useState(false);
  const completedCount = [apiKeyCreated, registryOpened, skillActivated].filter(Boolean).length;
  if (dismissed || completedCount === 3) return null;

  async function recordRegistryOpen(): Promise<void> {
    setRecordingRegistry(true);
    try {
      await fetch("/api/onboarding", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "registry_opened" }),
      });
    } finally {
      window.location.assign("/marketplace");
    }
  }

  async function dismissChecklist(): Promise<void> {
    setDismissed(true);
    await fetch("/api/onboarding", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "dismiss" }),
    }).catch(() => undefined);
  }

  return (
    <section className={styles.onboarding} aria-labelledby="onboarding-title">
      <div className={styles.onboardingHeader}>
        <div><h2 id="onboarding-title">Get started</h2><p>{completedCount} of 3 server-observed steps complete.</p></div>
        <button type="button" className={styles.onboardingDismiss} onClick={dismissChecklist} aria-label="Dismiss onboarding checklist"><X size={18} /></button>
      </div>
      <ol className={styles.onboardingList}>
        <ChecklistItem complete={apiKeyCreated} number={1} title="Create an API key" description="Create a key before connecting the SkillOS MCP server to your AI tool." href="/dashboard/api-keys" linkLabel="Open API keys" />
        <li className={styles.onboardingItem}>
          <StepIcon complete={registryOpened} />
          <div><strong>Browse the registry</strong><p>Review the available skills and their access tiers.</p>
            {registryOpened ? <span className={styles.onboardingDone}>Opened</span> : <button type="button" className="btn btn--secondary btn--sm" onClick={recordRegistryOpen} disabled={recordingRegistry}>{recordingRegistry ? <><CircleNotch size={14} className="animate-spin" /> Opening…</> : "Browse skills"}</button>}
          </div>
        </li>
        <ChecklistItem complete={skillActivated} number={3} title="Activate a skill" description="The final step completes only after SkillOS records a real skill activation." href="/marketplace" linkLabel="Choose a skill" />
      </ol>
    </section>
  );
}

function ChecklistItem({ complete, number, title, description, href, linkLabel }: { complete: boolean; number: number; title: string; description: string; href: string; linkLabel: string }): React.JSX.Element {
  return <li className={styles.onboardingItem}><StepIcon complete={complete} /><div><strong>{number}. {title}</strong><p>{description}</p>{complete ? <span className={styles.onboardingDone}>Completed</span> : <Link href={href} className="btn btn--secondary btn--sm">{linkLabel}</Link>}</div></li>;
}

function StepIcon({ complete }: { complete: boolean }): React.JSX.Element {
  return complete ? <CheckCircle size={24} weight="fill" className={styles.onboardingComplete} aria-label="Completed" /> : <Circle size={24} className={styles.onboardingPending} aria-label="Not completed" />;
}
