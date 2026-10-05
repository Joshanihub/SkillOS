/**
 * lib/email.ts — Transactional Email via Resend
 *
 * Activation requirements:
 *   - RESEND_API_KEY   — API key from resend.com (required)
 *   - RESEND_FROM_EMAIL — verified sender address (optional; defaults to noreply@founderskillos.xyz)
 *
 * Every function is a no-op when RESEND_API_KEY is absent, so the platform
 * degrades gracefully in local dev or CI environments without email config.
 * Errors from Resend are logged to stderr via console.error but never thrown — a failed email
 * must never abort a primary transaction (payment, auth, admin review).
 * Compatible with Edge Runtime (middleware) and Node.js.
 *
 * Integration points:
 *   - src/lib/auth.ts                                    → sendWelcomeEmail (createUser event)
 *   - src/app/api/admin/contributions/[id]/route.ts      → sendContributionApprovedEmail / sendContributionRejectedEmail
 *   - src/app/api/billing/webhook/route.ts               → sendUpgradeReceiptEmail (checkout.session.completed)
 *   - src/app/api/billing/webhook/route.ts               → sendPaymentFailedEmail (invoice.payment_failed dunning)
 */

import { Resend } from "resend";

const FROM = process.env.RESEND_FROM_EMAIL ?? "noreply@founderskillos.xyz";

/** Returns a Resend client or null when the key is not configured. */
function getResend(): Resend | null {
  const key = process.env.RESEND_API_KEY;
  if (!key) return null;
  return new Resend(key);
}

export interface EmailUser {
  email: string | null | undefined;
  name: string | null | undefined;
}

export type EmailDeliveryStatus = "sent" | "unconfigured" | "failed";

// ── Helpers ──────────────────────────────────────────────────────────────────

function firstName(user: EmailUser): string {
  return (user.name ?? "").split(" ")[0] || "there";
}

function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[character] ?? character);
}

/**
 * Wraps every template in a minimal, accessible HTML shell.
 * No images, no trackers — plain structure only.
 */
function htmlShell(title: string, bodyHtml: string): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${title}</title>
  <style>
    body { margin: 0; padding: 0; background: #f5f5f5; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; }
    .wrapper { max-width: 560px; margin: 40px auto; background: #ffffff; border-radius: 8px; overflow: hidden; border: 1px solid #e2e8f0; }
    .header { background: #0f172a; padding: 28px 32px; border-bottom: 2px solid #E8601F; }
    .logo { color: #FAF7F2; font-size: 20px; font-weight: 700; letter-spacing: -0.5px; text-decoration: none; }
    .logo span { color: #E8601F; }
    .body { padding: 32px; color: #1e293b; font-size: 15px; line-height: 1.6; }
    .footer { padding: 20px 32px; background: #f8fafc; border-top: 1px solid #e2e8f0; font-size: 12px; color: #64748b; line-height: 1.5; }
    .badge { display: inline-block; padding: 2px 8px; border-radius: 4px; font-size: 12px; font-weight: 600; background: #fff7ed; color: #c2410c; border: 1px solid #fed7aa; }
    a { color: #E8601F; }
  </style>
</head>
<body>
  <div class="wrapper">
    <div class="header">
      <span class="logo">Skill<span>OS</span></span>
    </div>
    <div class="body">
      ${bodyHtml}
    </div>
    <div class="footer">
      <p>SkillOS Labs Inc — The Open Standard for Auditable AI Skills</p>
      <p><a href="https://founderskillos.xyz">founderskillos.xyz</a> &middot; Apache 2.0 / BSL 1.1</p>
    </div>
  </div>
</body>
</html>`;
}

// ── Email Functions ──────────────────────────────────────────────────────────

/**
 * Sent when a user signs in for the first time (Auth.js createUser event).
 */
export async function sendWelcomeEmail(user: EmailUser): Promise<void> {
  const resend = getResend();
  if (!resend || !user.email) return;

  const name = firstName(user);
  const subject = "Welcome to SkillOS Labs Inc";
  const html = htmlShell(subject, `
    <p>Hi ${name},</p>
    <p>Welcome to SkillOS Labs Inc. Your account is ready.</p>
    <p>SkillOS Labs Inc gives you access to a standard registry of production-ready AI skills with strict quality gates, failure mode handling, and audit logging.</p>
    <p>Here's how to get started:</p>
    <ul>
      <li><a href="https://founderskillos.xyz/skills" style="color:#E8601F;">Browse the Skill Registry</a> — explore 50 production-verified skills across 5 tiers</li>
      <li><a href="https://founderskillos.xyz/studio" style="color:#E8601F;">Open Skill Studio</a> — create and test skills in your browser</li>
      <li><a href="https://founderskillos.xyz/docs/getting-started" style="color:#E8601F;">Connect your AI client</a> — configure Claude, Cursor, or your IDE with one CLI command</li>
    </ul>
    <p>Questions? Reply to this email or open an issue on <a href="https://github.com/Joshanihub/SkillOS" style="color:#E8601F;">GitHub</a>.</p>
  `);

  try {
    const { error } = await resend.emails.send({
      from: FROM,
      to: user.email,
      subject,
      html,
    });
    if (error) {
      console.error(`[Email] sendWelcomeEmail failed for ${user.email}: ${JSON.stringify(error)}`);
    }
  } catch (err) {
    console.error(`[Email] sendWelcomeEmail unexpected error: ${err instanceof Error ? err.message : String(err)}`);
  }
}

/**
 * Sent when an admin approves a skill contribution.
 */
export async function sendContributionApprovedEmail(
  user: EmailUser,
  skillName: string,
): Promise<void> {
  const resend = getResend();
  if (!resend || !user.email) return;

  const name = firstName(user);
  const subject = `Your skill contribution was approved — ${skillName}`;
  const html = htmlShell(subject, `
    <p>Hi ${name},</p>
    <p>Great news — your skill contribution <strong>${skillName}</strong> has been reviewed and <strong>approved</strong>. It is now live in the SkillOS Labs Inc registry.</p>
    <p>Thank you for improving the platform. Your contribution is credited to your profile.</p>
    <p>You can view the published skill in the <a href="https://founderskillos.xyz/skills" style="color:#E8601F;">skill registry</a>.</p>
  `);

  try {
    const { error } = await resend.emails.send({
      from: FROM,
      to: user.email,
      subject,
      html,
    });
    if (error) {
      console.error(`[Email] sendContributionApprovedEmail failed for ${user.email}: ${JSON.stringify(error)}`);
    }
  } catch (err) {
    console.error(`[Email] sendContributionApprovedEmail unexpected error: ${err instanceof Error ? err.message : String(err)}`);
  }
}

/**
 * Sent when an admin rejects a skill contribution, with optional reviewer notes.
 */
export async function sendContributionRejectedEmail(
  user: EmailUser,
  skillName: string,
  notes?: string | null,
): Promise<void> {
  const resend = getResend();
  if (!resend || !user.email) return;

  const name = firstName(user);
  const subject = `Update on your skill contribution — ${skillName}`;
  const notesHtml = notes
    ? `<p><strong>Reviewer notes:</strong></p><blockquote style="border-left:3px solid #cbd5e1;padding-left:12px;color:#475569;margin:12px 0;">${notes}</blockquote>`
    : "";

  const html = htmlShell(subject, `
    <p>Hi ${name},</p>
    <p>Your skill contribution <strong>${skillName}</strong> was reviewed and not approved at this time.</p>
    ${notesHtml}
    <p>Common reasons include missing SDS components, insufficient failure modes, or incomplete constraint matrices. You are welcome to revise and re-submit.</p>
    <p>Review the <a href="https://founderskillos.xyz/contribute" style="color:#E8601F;">contribution guidelines</a> to see the required components.</p>
  `);

  try {
    const { error } = await resend.emails.send({
      from: FROM,
      to: user.email,
      subject,
      html,
    });
    if (error) {
      console.error(`[Email] sendContributionRejectedEmail failed for ${user.email}: ${JSON.stringify(error)}`);
    }
  } catch (err) {
    console.error(`[Email] sendContributionRejectedEmail unexpected error: ${err instanceof Error ? err.message : String(err)}`);
  }
}

/**
 * Sent when a user successfully upgrades their plan (Stripe checkout.session.completed).
 */
export async function sendUpgradeReceiptEmail(
  user: EmailUser,
  plan: string,
  paymentProvider: "stripe" | "paystack" = "stripe",
): Promise<void> {
  const resend = getResend();
  if (!resend || !user.email) return;

  const name = firstName(user);
  const planLabel = plan.charAt(0).toUpperCase() + plan.slice(1);
  const subject = `You're now on the SkillOS Labs Inc ${planLabel} plan`;
  const html = htmlShell(subject, `
    <p>Hi ${name},</p>
    <p>Your upgrade to the <span class="badge">${planLabel}</span> plan is confirmed. You now have access to premium skills, higher rate limits, and all plan features.</p>
    <p>${paymentProvider === "stripe" ? "Stripe will send its payment receipt separately." : "Paystack will provide the payment confirmation for this charge."} If you have billing questions, use the billing support form with your account email.</p>
    <p>Head to your <a href="https://founderskillos.xyz/dashboard" style="color:#E8601F;">dashboard</a> to start using your new plan.</p>
  `);

  try {
    const { error } = await resend.emails.send({
      from: FROM,
      to: user.email,
      subject,
      html,
    });
    if (error) {
      console.error(`[Email] sendUpgradeReceiptEmail failed for ${user.email}: ${JSON.stringify(error)}`);
    }
  } catch (err) {
    console.error(`[Email] sendUpgradeReceiptEmail unexpected error: ${err instanceof Error ? err.message : String(err)}`);
  }
}

/**
 * Delivers an organization invitation when Resend is configured.
 * Failure mode: returns an explicit delivery state; callers must not represent
 * an invitation as delivered when email infrastructure is unavailable.
 */
export async function sendOrganizationInvitationEmail(input: {
  recipientEmail: string;
  organizationName: string;
  inviterName: string | null | undefined;
  role: "admin" | "member";
  acceptanceUrl: string;
}): Promise<EmailDeliveryStatus> {
  const resend = getResend();
  if (!resend) return "unconfigured";

  const inviter = escapeHtml(firstName({ name: input.inviterName, email: null }));
  const organization = escapeHtml(input.organizationName);
  const role = input.role === "admin" ? "administrator" : "member";
  const subject = `You are invited to join ${input.organizationName} on SkillOS Labs Inc`;
  const html = htmlShell(subject, `
    <p>Hi,</p>
    <p>${inviter} invited you to join <strong>${organization}</strong> as a ${role}.</p>
    <p><a href="${escapeHtml(input.acceptanceUrl)}" style="color:#E8601F;">Review and accept this invitation</a></p>
    <p>This invitation expires in seven days. If you were not expecting it, you can ignore this email.</p>
  `);

  try {
    const { error } = await resend.emails.send({ from: FROM, to: input.recipientEmail, subject, html });
    if (error) {
      console.error(`[Email] organization invitation delivery failed: ${error.name ?? "provider_error"}`);
      return "failed";
    }
    return "sent";
  } catch (error) {
    console.error(`[Email] organization invitation delivery failed: ${error instanceof Error ? error.name : "unknown"}`);
    return "failed";
  }
}

/**
 * Delivers a sales or billing enquiry to the operator-designated inbox.
 *
 * The recipient is deliberately an explicit environment value rather than the
 * sender address: a verified Resend sender cannot be assumed to receive mail.
 * It returns a delivery state so callers never claim that a message was sent
 * when the mail rail is unavailable.
 */
export interface SalesInquiryDelivery {
  inbox: EmailDeliveryStatus;
  autoReply: string;
}

export async function sendSalesInquiryEmail(input: {
  senderName: string;
  senderEmail: string;
  topic: "enterprise" | "billing" | "general";
  message: string;
}): Promise<SalesInquiryDelivery> {
  const resend = getResend();
  const salesInbox = process.env.SALES_INBOX_EMAIL?.trim();
  // Require a plain email address without display name brackets (e.g. "Name <email@domain.com>")
  if (!resend || !salesInbox || salesInbox.includes("<") || salesInbox.includes(">")) {
    return { inbox: "unconfigured", autoReply: "not_attempted" };
  }

  const subject = `[SkillOS Labs Inc ${input.topic}] enquiry from ${input.senderName}`;
  const html = htmlShell(subject, `
    <p><strong>Topic:</strong> ${escapeHtml(input.topic)}</p>
    <p><strong>From:</strong> ${escapeHtml(input.senderName)} (${escapeHtml(input.senderEmail)})</p>
    <p><strong>Message:</strong></p>
    <p>${escapeHtml(input.message).replace(/\n/g, "<br />")}</p>
  `);

  try {
    const { error } = await resend.emails.send({ from: FROM, to: salesInbox, replyTo: input.senderEmail, subject, html });
    if (error) {
      console.error(`[Email] sales enquiry delivery failed: ${error.name ?? "provider_error"}`);
      return { inbox: "failed", autoReply: "not_attempted" };
    }
    return { inbox: "sent", autoReply: "not_attempted" };
  } catch (error) {
    console.error(`[Email] sales enquiry delivery failed: ${error instanceof Error ? error.name : "unknown"}`);
    return { inbox: "failed", autoReply: "not_attempted" };
  }
}

/**
 * Dunning email — sent when Stripe raises invoice.payment_failed.
 *
 * The user has a grace period (configurable in the Stripe Dashboard) before
 * their subscription is cancelled. This email nudges them to update their
 * payment method before that deadline.
 *
 * Failure mode: returns void; callers must not throw if email delivery fails.
 * A failed dunning email must never block the webhook handler from returning 200.
 */
export async function sendPaymentFailedEmail(
  user: EmailUser,
  opts: {
    /** ISO-8601 timestamp when Stripe will next retry, or null if unknown */
    nextAttemptAt?: string | null;
    /** Plan that is at risk of cancellation */
    plan: string;
    /** Direct URL to the Stripe Customer Portal (optional — shown if provided) */
    portalUrl?: string | null;
  } = { plan: "pro" },
): Promise<void> {
  const resend = getResend();
  if (!resend || !user.email) return;

  const name = firstName(user);
  const planLabel = opts.plan.charAt(0).toUpperCase() + opts.plan.slice(1);
  const subject = `Action required: payment failed for your SkillOS Labs Inc ${planLabel} plan`;

  const retryNotice = opts.nextAttemptAt
    ? `<p>Stripe will automatically retry on <strong>${new Date(opts.nextAttemptAt).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" })}</strong>. If the retry also fails, your subscription will be cancelled and access downgraded to the Free plan.</p>`
    : `<p>Stripe will retry your payment automatically. If it continues to fail, your subscription will be cancelled and access downgraded to the Free plan.</p>`;

  const portalLink = opts.portalUrl
    ? `<p><a href="${escapeHtml(opts.portalUrl)}" style="color:#E8601F;">Update your payment method in the Stripe Customer Portal</a></p>`
    : `<p>Log in and go to <strong>Dashboard → Subscription</strong> to update your payment method before your next retry.</p>`;

  const html = htmlShell(subject, `
    <p>Hi ${name},</p>
    <p>We were unable to process your payment for the SkillOS Labs Inc <span class="badge">${planLabel}</span> plan. Your account remains active, but action is required to keep it that way.</p>
    ${retryNotice}
    ${portalLink}
    <p>If you believe this is an error, contact your bank or reach us at <a href="mailto:billing@founderskillos.xyz" style="color:#E8601F;">billing@founderskillos.xyz</a>.</p>
  `);

  try {
    const { error } = await resend.emails.send({
      from: FROM,
      to: user.email,
      subject,
      html,
    });
    if (error) {
      console.error(`[Email] sendPaymentFailedEmail failed for ${user.email}: ${JSON.stringify(error)}`);
    }
  } catch (err) {
    console.error(`[Email] sendPaymentFailedEmail unexpected error: ${err instanceof Error ? err.message : String(err)}`);
  }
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

export async function sendTicketResponseNotificationEmail(input: TicketResponseEmailInput): Promise<void> {
  const resend = getResend();
  if (!resend) return;

  const subject = `[Support #${input.ticketId.slice(0, 8)}] New reply: ${input.ticketSubject}`;
  const html = htmlShell(subject, `
    <p>Hi ${escapeHtml(input.recipientName)},</p>
    <p><strong>${escapeHtml(input.responderName)}</strong> (${escapeHtml(input.responderRole)}) has replied to your support ticket:</p>
    <blockquote style="border-left: 3px solid #E8601F; padding-left: 12px; margin: 16px 0; color: #615B53; font-style: italic;">
      ${escapeHtml(input.messageSnippet)}
    </blockquote>
    <p>You can view and reply to the full thread in your dashboard:</p>
    <p><a href="https://founderskillos.xyz/support?ticket=${encodeURIComponent(input.ticketId)}" style="color:#E8601F; font-weight: 600;">View Ticket Thread →</a></p>
  `);

  try {
    const { error } = await resend.emails.send({
      from: FROM,
      to: input.toEmail,
      subject,
      html,
    });
    if (error) {
      console.error(`[Email] sendTicketResponseNotificationEmail failed: ${JSON.stringify(error)}`);
    }
  } catch (err) {
    console.error(`[Email] sendTicketResponseNotificationEmail error: ${err instanceof Error ? err.message : String(err)}`);
  }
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

export async function sendNewTicketNotificationEmail(input: NewTicketEmailInput): Promise<void> {
  const resend = getResend();
  if (!resend) return;

  const subject = `[Support #${input.ticketId.slice(0, 8)}] New ticket (${input.priority}): ${input.ticketSubject}`;
  const html = htmlShell(subject, `
    <p>A new support ticket has been submitted on SkillOS Labs Inc:</p>
    <ul style="list-style: none; padding: 0;">
      <li><strong>User:</strong> ${escapeHtml(input.userName)}</li>
      <li><strong>Category:</strong> ${escapeHtml(input.category)}</li>
      <li><strong>Priority:</strong> <span class="badge">${escapeHtml(input.priority)}</span></li>
    </ul>
    <blockquote style="border-left: 3px solid #E8601F; padding-left: 12px; margin: 16px 0; color: #615B53;">
      ${escapeHtml(input.messageSnippet)}
    </blockquote>
    <p><a href="https://founderskillos.xyz/admin/support" style="color:#E8601F; font-weight: 600;">Triage in Admin Dashboard →</a></p>
  `);

  try {
    const { error } = await resend.emails.send({
      from: FROM,
      to: input.toEmail,
      subject,
      html,
    });
    if (error) {
      console.error(`[Email] sendNewTicketNotificationEmail failed: ${JSON.stringify(error)}`);
    }
  } catch (err) {
    console.error(`[Email] sendNewTicketNotificationEmail error: ${err instanceof Error ? err.message : String(err)}`);
  }
}
