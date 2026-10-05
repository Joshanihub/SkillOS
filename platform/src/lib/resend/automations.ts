/**
 * platform/src/lib/resend/automations.ts
 *
 * Lifecycle Automation Sequences for SkillOS Labs Inc
 * Each track is a typed array of AutomationStep objects consumed by Inngest
 * for durable, retryable dispatch. Never call sendEmail() directly from
 * automation steps — always emit an Inngest event so retry/dead-letter
 * policies apply at the infrastructure level.
 */

export interface DripStep {
  event: "notification/send.email";
  delaySeconds: number;
  label: string;
  templateKey: string;
  data: Record<string, string | number | boolean | null>;
}

export interface AutomationTrack {
  id: string;
  name: string;
  description: string;
  steps: DripStep[];
}

const DAY = 86_400;

// ── Track 1: User Onboarding (Day 0-7) ──────────────────────────────────────
export const onboardingTrack: AutomationTrack = {
  id: "onboarding-v1",
  name: "New User Onboarding",
  description: "4-step sequence delivering progressive value over the first 7 days.",
  steps: [
    {
      event: "notification/send.email",
      delaySeconds: 0,
      label: "Day 0 - Welcome",
      templateKey: "welcome",
      data: { cta_url: "https://founderskillos.xyz/dashboard", cta_label: "Open Dashboard" },
    },
    {
      event: "notification/send.email",
      delaySeconds: 2 * DAY,
      label: "Day 2 - First Skill",
      templateKey: "automation.first_skill",
      data: {
        subject: "Your first skill is one command away",
        preview_text: "Install the SkillOS CLI and connect your AI client in under 2 minutes.",
        heading: "Run your first skill",
        body_html: "<p>Most SkillOS users get their first skill running in under 2 minutes. Run: <code>npx -y skillos-cli install --profile default</code></p>",
        cta_url: "https://founderskillos.xyz/docs/getting-started",
        cta_label: "View Setup Guide",
      },
    },
    {
      event: "notification/send.email",
      delaySeconds: 5 * DAY,
      label: "Day 5 - Connect IDE",
      templateKey: "automation.connect_ide",
      data: {
        subject: "Connect SkillOS to your IDE",
        preview_text: "Bring SkillOS skills directly into Cursor, Windsurf, or VS Code.",
        heading: "Supercharge your IDE",
        body_html: "<p>SkillOS works inside your code editor via MCP. Point your IDE at our endpoint and every skill becomes a context-aware tool with full audit logging.</p>",
        cta_url: "https://founderskillos.xyz/connect-ide",
        cta_label: "Connect My IDE",
      },
    },
    {
      event: "notification/send.email",
      delaySeconds: 7 * DAY,
      label: "Day 7 - Pro Nudge",
      templateKey: "automation.upgrade_nudge",
      data: {
        subject: "How is SkillOS working for you?",
        preview_text: "Unlock unlimited skill executions and team-wide Workforce agents.",
        heading: "Ready to go further?",
        body_html: "<p>Teams that upgrade to Pro see an average 4x increase in skill utilisation within 30 days. Pro unlocks unlimited executions, Workforce orchestration, Agent Passports, and priority support.</p>",
        cta_url: "https://founderskillos.xyz/pricing",
        cta_label: "View Pro Plans",
      },
    },
  ],
};

// ── Track 2: Skill Creator Journey (Day 0-14) ────────────────────────────────
export const skillCreatorTrack: AutomationTrack = {
  id: "skill-creator-v1",
  name: "Skill Creator Journey",
  description: "3-step sequence guiding contributors from submission through approval.",
  steps: [
    {
      event: "notification/send.email",
      delaySeconds: 0,
      label: "Day 0 - Submission Received",
      templateKey: "skill_submitted",
      data: { cta_url: "https://founderskillos.xyz/studio", cta_label: "View in Skill Studio" },
    },
    {
      event: "notification/send.email",
      delaySeconds: 3 * DAY,
      label: "Day 3 - Review Tips",
      templateKey: "automation.review_tips",
      data: {
        subject: "Top reasons skills get approved faster",
        preview_text: "3 things reviewers check first that most contributors miss.",
        heading: "Maximise your approval chances",
        body_html: "<p>Reviewers prioritise: (1) complete failure modes in SDS, (2) a constraint matrix with rate limits and token budgets, (3) a public runbook link.</p>",
        cta_url: "https://founderskillos.xyz/contribute",
        cta_label: "Review Contribution Guide",
      },
    },
    {
      event: "notification/send.email",
      delaySeconds: 14 * DAY,
      label: "Day 14 - Community Invite",
      templateKey: "automation.community_invite",
      data: {
        subject: "Join the SkillOS contributors community",
        preview_text: "Connect with other skill authors, get feedback, and collaborate.",
        heading: "You are part of something bigger",
        body_html: "<p>Join GitHub Discussions to get early spec access, request peer reviews, and vote on registry expansions.</p>",
        cta_url: "https://github.com/Joshanihub/SkillOS/discussions",
        cta_label: "Join Discussions",
      },
    },
  ],
};

// ── Track 3: Enterprise Trial (Day 0-30) ─────────────────────────────────────
export const enterpriseTrialTrack: AutomationTrack = {
  id: "enterprise-trial-v1",
  name: "Enterprise Trial Kickoff",
  description: "5-step sequence over 30 days driving team adoption and expansion.",
  steps: [
    {
      event: "notification/send.email",
      delaySeconds: 0,
      label: "Day 0 - Enterprise Kickoff",
      templateKey: "automation.enterprise_kickoff",
      data: {
        subject: "Your SkillOS Enterprise workspace is ready",
        preview_text: "SSO, audit export, SLA guarantees — all activated.",
        heading: "Enterprise workspace activated",
        body_html: "<p>SAML SSO, audit log streaming, custom rate limits, and P1 SLA are now active. Your Customer Success Manager will contact you within 24 hours.</p>",
        cta_url: "https://founderskillos.xyz/dashboard",
        cta_label: "Open Workspace",
      },
    },
    {
      event: "notification/send.email",
      delaySeconds: 3 * DAY,
      label: "Day 3 - Security Checklist",
      templateKey: "automation.security_checklist",
      data: {
        subject: "Complete your enterprise security setup",
        preview_text: "5-step checklist to meet SOC 2 requirements before team rollout.",
        heading: "5-step security checklist",
        body_html: "<p>Enable SAML SSO, configure IP allowlist, set API key expiry, enable audit log streaming, and configure agent budget alerts.</p>",
        cta_url: "https://founderskillos.xyz/dashboard/settings",
        cta_label: "Open Security Settings",
      },
    },
    {
      event: "notification/send.email",
      delaySeconds: 7 * DAY,
      label: "Day 7 - Team Rollout",
      templateKey: "automation.team_rollout",
      data: {
        subject: "Ready to invite your team?",
        preview_text: "Bulk-invite via CSV, set role defaults, and configure skill access policies.",
        heading: "Roll out to your team",
        body_html: "<p>Upload a CSV to bulk-invite, set default roles, configure tier access per department, and enable Workforce shared budget pools.</p>",
        cta_url: "https://founderskillos.xyz/dashboard/workforce",
        cta_label: "Manage Workforce",
      },
    },
    {
      event: "notification/send.email",
      delaySeconds: 14 * DAY,
      label: "Day 14 - ROI Check-in",
      templateKey: "automation.roi_checkin",
      data: {
        subject: "2-week check-in: how is SkillOS performing?",
        preview_text: "Review your team execution metrics and discover usage patterns.",
        heading: "Your 2-week performance snapshot",
        body_html: "<p>Review execution volume, failure rates by skill, and per-user costs in your admin dashboard. Flag anything above 5% failure rate for remediation.</p>",
        cta_url: "https://founderskillos.xyz/admin/ai-costs",
        cta_label: "View Cost Dashboard",
      },
    },
    {
      event: "notification/send.email",
      delaySeconds: 30 * DAY,
      label: "Day 30 - Expansion Review",
      templateKey: "automation.expansion_renewal",
      data: {
        subject: "30-day enterprise review",
        preview_text: "Your team has been on SkillOS for a month. Let us talk expansion.",
        heading: "One month in",
        body_html: "<p>Most enterprise teams are ready after 30 days to expand seat count, contribute proprietary skills to a private registry, and integrate audit streams into GRC platforms.</p>",
        cta_url: "https://founderskillos.xyz/contact?topic=enterprise",
        cta_label: "Schedule Expansion Review",
      },
    },
  ],
};

// ── Track 4: Re-engagement (14-day inactive) ─────────────────────────────────
export const reEngagementTrack: AutomationTrack = {
  id: "re-engagement-v1",
  name: "Re-Engagement",
  description: "2-step win-back sequence for users inactive for 14+ days.",
  steps: [
    {
      event: "notification/send.email",
      delaySeconds: 0,
      label: "Day 0 - Re-engagement Nudge",
      templateKey: "automation.re_engage",
      data: {
        subject: "We have not seen you in a while",
        preview_text: "3 new Tier 1 skills were added since you last logged in.",
        heading: "New skills you might have missed",
        body_html: "<p>New in the registry: code-reviewer-v2 (diff annotations + security scanning), doc-generator (auto-generates API docs), test-case-writer (produces Jest/Vitest specs).</p>",
        cta_url: "https://founderskillos.xyz/skills",
        cta_label: "Explore New Skills",
      },
    },
    {
      event: "notification/send.email",
      delaySeconds: 7 * DAY,
      label: "Day 7 - Final Win-back",
      templateKey: "automation.win_back",
      data: {
        subject: "Still there? Here is something to help",
        preview_text: "A 5-minute tutorial to get your first automated workflow running.",
        heading: "One workflow, 5 minutes",
        body_html: "<p>If setup felt complex, our guided 5-minute quickstart gets you to a running workflow without touching config files.</p>",
        cta_url: "https://founderskillos.xyz/docs/quickstart",
        cta_label: "Start 5-Minute Tutorial",
      },
    },
  ],
};

// ── Registry ─────────────────────────────────────────────────────────────────

export const AUTOMATION_TRACKS: Record<string, AutomationTrack> = {
  onboarding: onboardingTrack,
  skill_creator: skillCreatorTrack,
  enterprise_trial: enterpriseTrialTrack,
  re_engagement: reEngagementTrack,
};

export function getAutomationSteps(trackId: string): DripStep[] {
  return AUTOMATION_TRACKS[trackId]?.steps ?? [];
}

