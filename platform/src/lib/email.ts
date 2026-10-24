/**
 * lib/email.ts — Transactional Email via Inngest + Resend
 *
 * ARCHITECTURE (BQ-02 — Async Event Bus):
 * ─────────────────────────────────────────
 * All email dispatch now routes through Inngest by emitting a
 * "notification/send.email" event. The notification-dispatcher Inngest function
 * receives the event and handles Resend delivery with:
 *   - 3 automatic retries (exponential backoff: 30s → 2m → 10m)
 *   - Dead-letter capture in Inngest event history (30-day retention)
 *   - Per-attempt structured logging
 *   - Rate limiting (100/60s, matching Resend free tier)
 *
 * FALLBACK:
 *   When INNGEST_EVENT_KEY is not set (local dev / CI), the function falls back
 *   to a direct non-blocking Resend call, preserving the original behaviour.
 *   This means zero configuration changes are needed for local development.
 *
 * ACTIVATION REQUIREMENTS:
 *   RESEND_API_KEY       — API key from resend.com (required for any delivery)
 *   RESEND_FROM_EMAIL    — verified sender address (default: noreply@founderskillos.xyz)
 *   INNGEST_EVENT_KEY    — from Inngest dashboard (enables async bus in production)
 *   SALES_INBOX_EMAIL    — support@founderskillos.xyz (plain email, no brackets)
 *   SUPPORT_ADMIN_EMAIL  — support@founderskillos.xyz (receives new ticket alerts)
 *
 * FAILURE CONTRACT:
 *   No function in this module throws. A failed email must never abort a primary
 *   transaction (payment, auth, admin review, webhook handler).
 *
 * INTEGRATION POINTS:
 *   src/lib/auth.ts                                    → sendWelcomeEmail
 *   src/app/api/admin/contributions/[id]/route.ts      → sendContributionApprovedEmail / Rejected
 *   src/app/api/billing/webhook/route.ts               → sendUpgradeReceiptEmail / sendPaymentFailedEmail
 *   src/app/api/support/tickets/route.ts               → sendNewTicketNotificationEmail
 *   src/app/api/support/tickets/[id]/responses/route.ts → sendTicketResponseNotificationEmail
 */

import { Resend } from "resend";
import { inngest } from "./inngest/client";

// ── Configuration ─────────────────────────────────────────────────────────────

const FROM = process.env.RESEND_FROM_EMAIL ?? "noreply@founderskillos.xyz";
const SUPPORT_ADMIN_EMAIL =
  process.env.SUPPORT_ADMIN_EMAIL ?? "support@founderskillos.xyz";

function getResend(): Resend | null {
  const key = process.env.RESEND_API_KEY;
  if (!key) return null;
  return new Resend(key);
}

/** Returns true when Inngest is configured for async dispatch (production mode). */
function inngestConfigured(): boolean {
  return Boolean(process.env.INNGEST_EVENT_KEY);
}

/** Short anti-phishing code — same code across retries so recipients can verify. */
function generateAntiPhishingCode(): string {
  return Math.random().toString(36).slice(2, 6).toUpperCase();
}

// ── Public Types ──────────────────────────────────────────────────────────────

export interface EmailUser {
  email: string | null | undefined;
  name: string | null | undefined;
}

export type EmailDeliveryStatus = "sent" | "unconfigured" | "failed";
export type ReviewNotificationStatus = "accepted" | "unconfigured" | "failed" | "not_applicable";

export interface SalesInquiryDelivery {
  inbox: EmailDeliveryStatus;
  autoReply: string;
}

// ── Core Dispatcher ───────────────────────────────────────────────────────────

/**
 * Routes an email through Inngest (production) or direct Resend (local/CI).
 * Never throws. Returns true if the event was queued or the direct send succeeded.
 */
async function dispatchEmail(
  templateKey: string,
  recipient: { email: string; name?: string | null },
  payload: Record<string, unknown>
): Promise<boolean> {
  if (!recipient.email) return false;

  const antiPhishingCode = generateAntiPhishingCode();

  // ── Production path: emit Inngest event ──────────────────────────────────
  if (inngestConfigured()) {
    try {
      await inngest.send({
        name: "notification/send.email",
        data: {
          templateKey,
          recipient,
          payload,
          antiPhishingCode,
        },
      });
      return true;
    } catch (err) {
      // Inngest send failure → fall through to direct Resend as last resort
      console.error(
        `[Email] Inngest send failed for ${templateKey}/${recipient.email} — falling back to direct Resend: ${err instanceof Error ? err.message : String(err)}`
      );
    }
  }

  // ── Fallback / local path: direct Resend ─────────────────────────────────
  const resend = getResend();
  if (!resend) {
    console.warn(
      `[Email] RESEND_API_KEY not set. Skipping ${templateKey} for ${recipient.email}.`
    );
    return false;
  }

  try {
    // Dynamically import to avoid circular dependencies and keep Edge Runtime safe.
    const { dispatchDirectEmail } = await import("./resend/direct-send");
    return await dispatchDirectEmail(resend, FROM, templateKey, recipient, payload, antiPhishingCode);
  } catch (err) {
    console.error(
      `[Email] Direct Resend failed for ${templateKey}/${recipient.email}: ${err instanceof Error ? err.message : String(err)}`
    );
    return false;
  }
}

// ── Email Functions ───────────────────────────────────────────────────────────

/** Sent on first sign-in (Auth.js createUser event). */
export async function sendWelcomeEmail(user: EmailUser): Promise<void> {
  if (!user.email) return;
  await dispatchEmail("welcome", { email: user.email, name: user.name }, {
    dashboardUrl: "https://founderskillos.xyz/dashboard",
    docsUrl: "https://founderskillos.xyz/docs",
    cliInstallUrl: "https://founderskillos.xyz/docs/getting-started",
  });
}

/** Sent when an admin approves a skill contribution. */
export async function sendContributionApprovedEmail(
  user: EmailUser,
  publication: {
    skillName: string;
    slug: string;
    version: string;
    tier: number;
    publishedUrl: string;
    mcpCommand: string;
  },
): Promise<ReviewNotificationStatus> {
  return dispatchReviewNotification(user, "skill_approved", publication);
}

/** Approval for a packaged registry skill is not publication until source deploy completes. */
export async function sendContributionApprovedPendingReleaseEmail(
  user: EmailUser,
  publication: { skillName: string; slug: string; reviewUrl: string },
): Promise<ReviewNotificationStatus> {
  return dispatchReviewNotification(user, "skill_approved_pending_release", publication);
}

/** Sent when an admin requests changes on a skill contribution. */
export async function sendContributionRejectedEmail(
  user: EmailUser,
  skillName: string,
  notes?: string | null,
  decision: "rejected" | "changes_requested" = "changes_requested",
): Promise<ReviewNotificationStatus> {
  return dispatchReviewNotification(user, "skill_changes_requested", {
    skillName,
    slug: skillName,
    reason: notes?.trim() || "No reviewer notes were provided. Check Skill Studio for the recorded decision.",
    editUrl: `https://founderskillos.xyz/studio`,
    decision,
  });
}

async function dispatchReviewNotification(
  user: EmailUser,
  templateKey: string,
  payload: Record<string, unknown>,
): Promise<ReviewNotificationStatus> {
  if (!user.email) return "not_applicable";
  const accepted = await dispatchEmail(templateKey, { email: user.email, name: user.name }, payload);
  if (accepted) return "accepted";
  return process.env.INNGEST_EVENT_KEY || process.env.RESEND_API_KEY ? "failed" : "unconfigured";
}

/** Sent on Stripe checkout.session.completed. */
export async function sendUpgradeReceiptEmail(
  user: EmailUser,
  plan: string,
  paymentProvider: "stripe" | "paystack" = "stripe"
): Promise<void> {
  if (!user.email) return;
  await dispatchEmail("upgrade_receipt", { email: user.email, name: user.name }, {
    plan,
    paymentProvider,
    dashboardUrl: "https://founderskillos.xyz/dashboard",
    billingEmail: "billing@founderskillos.xyz",
  });
}

/** Dunning email on invoice.payment_failed. */
export async function sendPaymentFailedEmail(
  user: EmailUser,
  opts: {
    nextAttemptAt?: string | null;
    plan: string;
    portalUrl?: string | null;
  } = { plan: "pro" }
): Promise<void> {
  if (!user.email) return;
  await dispatchEmail("payment_failed", { email: user.email, name: user.name }, {
    plan: opts.plan,
    nextAttemptAt: opts.nextAttemptAt ?? null,
    portalUrl: opts.portalUrl ?? null,
    billingEmail: "billing@founderskillos.xyz",
  });
}

/** Sends a single threshold-crossing quota notice when the account opted in. */
export async function sendQuotaWarningEmail(input: {
  user: EmailUser;
  plan: string;
  skillAccessLevel: "ordinary" | "premium" | "enterprise_only";
  usedCount: number;
  maxLimit: number;
  resetAt: Date;
}): Promise<void> {
  const recipientEmail = input.user.email;
  if (!recipientEmail) return;
  try {
    const percentageUsed = Math.min(100, Math.floor((input.usedCount / input.maxLimit) * 100));
    const accepted = await dispatchEmail("quota_warning", { email: recipientEmail, name: input.user.name }, {
      currentTier: input.plan,
      metricName: `${input.skillAccessLevel} skill activations`,
      usedCount: input.usedCount,
      maxLimit: input.maxLimit,
      percentageUsed,
      resetDate: `${input.resetAt.toISOString().slice(0, 10)} at 00:00 UTC`,
      upgradeUrl: "https://founderskillos.xyz/dashboard/subscription",
    });
    if (!accepted) {
      console.warn("[Email] Quota warning was not accepted by the configured notification provider.", {
        component: "billing-quota-email",
        check: "notification-dispatch",
      });
    }
  } catch (error) {
    console.error("[Email] Quota warning dispatch failed.", {
      component: "billing-quota-email",
      check: "notification-dispatch",
      errorName: error instanceof Error ? error.name : "UnknownError",
    });
  }
}

/** Org invitation delivery — returns explicit status (callers must not assume success). */
export async function sendOrganizationInvitationEmail(input: {
  recipientEmail: string;
  organizationName: string;
  inviterName: string | null | undefined;
  role: "admin" | "member";
  acceptanceUrl: string;
}): Promise<EmailDeliveryStatus> {
  const resend = getResend();
  if (!resend) return "unconfigured";

  const ok = await dispatchEmail(
    "org_invitation",
    { email: input.recipientEmail, name: null },
    {
      organizationName: input.organizationName,
      inviterName: input.inviterName ?? "A team member",
      role: input.role,
      acceptanceUrl: input.acceptanceUrl,
    }
  );

  return ok ? "sent" : "failed";
}

/** Sales / billing enquiry — routes to support inbox. */
export async function sendSalesInquiryEmail(input: {
  senderName: string;
  senderEmail: string;
  topic: "enterprise" | "billing" | "general";
  message: string;
}): Promise<SalesInquiryDelivery> {
  const resend = getResend();
  const salesInbox =
    process.env.SALES_INBOX_EMAIL?.trim() ?? SUPPORT_ADMIN_EMAIL;

  if (!resend || !salesInbox || salesInbox.includes("<") || salesInbox.includes(">")) {
    return { inbox: "unconfigured", autoReply: "not_attempted" };
  }

  const ok = await dispatchEmail(
    "sales_inquiry",
    { email: salesInbox, name: "SkillOS Support" },
    {
      senderName: input.senderName,
      senderEmail: input.senderEmail,
      topic: input.topic,
      message: input.message,
      replyTo: input.senderEmail,
    }
  );

  return { inbox: ok ? "sent" : "failed", autoReply: "not_attempted" };
}

// ── Support Ticket Notifications ──────────────────────────────────────────────

export interface TicketResponseEmailInput {
  toEmail: string;
  recipientName: string;
  ticketId: string;
  ticketSubject: string;
  responderName: string;
  responderRole: string;
  messageSnippet: string;
}

export async function sendTicketResponseNotificationEmail(
  input: TicketResponseEmailInput
): Promise<void> {
  await dispatchEmail(
    "ticket_response",
    { email: input.toEmail, name: input.recipientName },
    {
      ticketId: input.ticketId,
      ticketSubject: input.ticketSubject,
      responderName: input.responderName,
      responderRole: input.responderRole,
      messageSnippet: input.messageSnippet,
      ticketUrl: `https://founderskillos.xyz/support?ticket=${encodeURIComponent(input.ticketId)}`,
    }
  );
}

export interface NewTicketEmailInput {
  toEmail: string;
  ticketId: string;
  ticketSubject: string;
  userName: string;
  priority: string;
  category: string;
  messageSnippet: string;
}

export async function sendNewTicketNotificationEmail(
  input: NewTicketEmailInput
): Promise<void> {
  // Route to the support admin inbox
  const adminEmail =
    process.env.SUPPORT_ADMIN_EMAIL?.trim() ?? SUPPORT_ADMIN_EMAIL;
  await dispatchEmail(
    "ticket_created",
    { email: adminEmail, name: "SkillOS Support Team" },
    {
      ticketId: input.ticketId,
      ticketSubject: input.ticketSubject,
      userName: input.userName,
      priority: input.priority,
      category: input.category,
      messageSnippet: input.messageSnippet,
      adminUrl: "https://founderskillos.xyz/admin/support",
    }
  );
}
