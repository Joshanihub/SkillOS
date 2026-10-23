/**
 * platform/src/lib/resend/types.ts
 *
 * Comprehensive TypeScript definitions for all Resend transactional emails,
 * broadcasts, automation drip workflows, and template payloads.
 */

export interface EmailRecipient {
  email: string;
  name?: string | null;
}

export type EmailDeliveryStatus = "sent" | "unconfigured" | "failed" | "queued";

// ── 1. Welcome & Onboarding ──────────────────────────────────────────────────
export interface WelcomeEmailPayload {
  recipient: EmailRecipient;
  dashboardUrl?: string;
  docsUrl?: string;
  cliInstallCmd?: string;
}

// ── 2. Skill Lifecycle ───────────────────────────────────────────────────────
export interface SkillSubmittedPayload {
  recipient: EmailRecipient;
  skillName: string;
  slug: string;
  version: string;
  tier: number;
  reviewUrl: string;
}

export interface SkillApprovedPayload {
  recipient: EmailRecipient;
  skillName: string;
  slug: string;
  version: string;
  tier: number;
  publishedUrl: string;
  mcpCommand: string;
}

export interface SkillApprovedPendingReleasePayload {
  recipient: EmailRecipient;
  skillName: string;
  slug: string;
  reviewUrl: string;
}

export interface SkillRejectedPayload {
  recipient: EmailRecipient;
  skillName: string;
  slug: string;
  reason: string;
  editUrl: string;
  decision?: "rejected" | "changes_requested";
  sdsViolations?: string[];
}

// ── 3. Billing & Receipts ────────────────────────────────────────────────────
export interface UpgradeReceiptPayload {
  recipient: EmailRecipient;
  planName: string;
  amountUsd: number | string;
  interval: "month" | "year";
  invoiceNumber?: string;
  nextBillingDate?: string;
  portalUrl?: string;
  featuresUnlocked?: string[];
}

export interface PaymentFailedPayload {
  recipient: EmailRecipient;
  planName: string;
  amountDue: number | string;
  nextAttemptDate?: string;
  portalUrl?: string;
}

// ── 4. Support Tickets ───────────────────────────────────────────────────────
export interface TicketCreatedPayload {
  recipient: EmailRecipient;
  ticketId: string;
  ticketNumber: string;
  subject: string;
  category: string;
  priority: string;
  messageSnippet: string;
  ticketUrl: string;
}

export interface TicketResponsePayload {
  recipient: EmailRecipient;
  ticketId: string;
  ticketNumber: string;
  subject: string;
  responderName: string;
  responderRole: string;
  messageSnippet: string;
  ticketUrl: string;
}

export interface TicketResolvedPayload {
  recipient: EmailRecipient;
  ticketId: string;
  ticketNumber: string;
  subject: string;
  resolutionSummary?: string;
  ticketUrl: string;
}

// ── 5. Security & Governance ─────────────────────────────────────────────────
export interface ApiKeyCreatedPayload {
  recipient: EmailRecipient;
  keyName: string;
  keyPrefix: string;
  scopes: string[];
  createdAt: string;
  ipAddress?: string;
  dashboardUrl: string;
}

export interface AgentPassportSecurityPayload {
  recipient: EmailRecipient;
  agentName: string;
  agentId: string;
  action: "created" | "rotated" | "revoked" | "delegation_modified";
  timestamp: string;
  actorHandle: string;
  passportUrl: string;
}

// ── 6. Team & Workforce ──────────────────────────────────────────────────────
export interface OrgInvitationPayload {
  recipient: EmailRecipient;
  orgName: string;
  inviterName: string;
  role: "admin" | "member" | "viewer";
  inviteUrl: string;
  expiresInDays?: number;
}

// ── 7. Quota & Limits ────────────────────────────────────────────────────────
export interface QuotaWarningPayload {
  recipient: EmailRecipient;
  currentTier: string;
  metricName: string;
  usedCount: number;
  maxLimit: number;
  percentageUsed: number;
  resetDate: string;
  upgradeUrl: string;
}

// ── 8. Sales & Enterprise ────────────────────────────────────────────────────
export interface SalesInquiryPayload {
  senderName: string;
  senderEmail: string;
  companyName: string;
  teamSize?: string;
  message: string;
  estimatedVolume?: string;
  targetUseCases?: string[];
}

// ── 9. Broadcasts & Community ────────────────────────────────────────────────
export interface BroadcastCampaign {
  id: string;
  title: string;
  subject: string;
  previewText: string;
  audience: "all_users" | "pro_team" | "developers" | "waitlist";
  markdownContent: string;
  ctaText?: string;
  ctaUrl?: string;
}

// ── 10. Automations (Drip Sequences) ─────────────────────────────────────────
export type AutomationTrigger =
  | "user.signed_up"
  | "skill.first_activated"
  | "ide.connected"
  | "trial.ending_soon"
  | "account.inactive_30d";

export interface AutomationStep {
  stepId: string;
  delayHours: number;
  templateId: string;
  subject: string;
}
