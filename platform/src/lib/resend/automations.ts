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
        preview_text: "Follow the setup guide to install the SkillOS CLI and connect an AI client.",
        heading: "Run your first skill",
        body_html: "<p>Use the setup guide to configure the CLI and your chosen AI client. Then browse the available registry skills and follow the activation instructions.</p>",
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
        body_html: "<p>Follow the client-specific setup guide to connect an IDE through MCP. Available tools and authorization depend on the endpoint and client configuration; check the connection before using a tool.</p>",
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
        preview_text: "Compare the current plan limits and features in the pricing page.",
        heading: "Ready to go further?",
        body_html: "<p>Review the current plan limits and feature availability before upgrading. Workspace access is governed by the active subscription and entitlement policy.</p>",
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
    description: "3-step sequence with submission guidance and registry links.",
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
        subject: "A checklist for your skill submission",
        preview_text: "Review the contribution guide before you submit changes.",
        heading: "Review your submission",
        body_html: "<p>Use the contribution guide to check your skill structure, boundaries, failure handling, and supporting evidence. Passing a structural check does not guarantee publication or correctness.</p>",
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
        preview_text: "Share questions and feedback with other contributors.",
        heading: "Join the contributor discussion",
        body_html: "<p>Use GitHub Discussions to share questions and feedback about the SkillOS project.</p>",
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
        subject: "Review SkillOS Enterprise availability",
        preview_text: "Check which Enterprise features are available in the current deployment.",
        heading: "Review current feature availability",
        body_html: "<p>Enterprise features are not automatically enabled by plan selection. Check the current Enterprise page for availability. No service-level commitment or customer-success contact has been confirmed.</p>",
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
        preview_text: "Review the security controls currently available in your workspace.",
        heading: "Review available security controls",
        body_html: "<p>Review the controls currently available in your workspace. This checklist is not a SOC 2 assessment or compliance attestation. SAML SSO and customer-configured audit streaming are not available in this deployment.</p>",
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
        preview_text: "Review the member and agent-seat controls currently available.",
        heading: "Roll out to your team",
        body_html: "<p>Review the member, agent-seat, and workflow controls currently shown in your Workforce workspace. Bulk CSV invitations, department-level tier policies, and shared agent budget pools are not available in this deployment.</p>",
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
        preview_text: "Review the account information and usage data currently available.",
        heading: "Review available account data",
        body_html: "<p>Review the information currently available in your dashboard. Per-user execution costs and a complete failure-rate report are not available in this deployment.</p>",
        cta_url: "https://founderskillos.xyz/dashboard",
        cta_label: "Open Dashboard",
      },
    },
    {
      event: "notification/send.email",
      delaySeconds: 30 * DAY,
      label: "Day 30 - Expansion Review",
      templateKey: "automation.expansion_renewal",
      data: {
        subject: "30-day enterprise review",
        preview_text: "Check current feature availability before planning expansion.",
        heading: "One month in",
        body_html: "<p>Review current Enterprise feature availability before planning an expansion. Private registries, SSO, and customer-configured audit streaming are not available in this deployment.</p>",
        cta_url: "https://founderskillos.xyz/dashboard/enterprise",
        cta_label: "Review Enterprise Availability",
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
        preview_text: "Browse the registry to see the skills currently available.",
        heading: "Explore the current registry",
        body_html: "<p>Visit the registry to browse currently listed skills, their access levels, and their published descriptions.</p>",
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
        preview_text: "Review the setup guide for your next SkillOS step.",
        heading: "Continue with the setup guide",
        body_html: "<p>If setup felt complex, review the getting-started guide and confirm each step in your own client.</p>",
        cta_url: "https://founderskillos.xyz/docs/getting-started",
        cta_label: "Open Setup Guide",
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

