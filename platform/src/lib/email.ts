/**
 * lib/email.ts — Transactional Email via Resend
 *
 * Activation requirements:
 *   - RESEND_API_KEY   — API key from resend.com (required)
 *   - RESEND_FROM_EMAIL — verified sender address (optional; defaults to noreply@skillos.dev)
 *
 * Every function is a no-op when RESEND_API_KEY is absent, so the platform
 * degrades gracefully in local dev or CI environments without email config.
 * Errors from Resend are logged to stderr but never thrown — a failed email
 * must never abort a primary transaction (payment, auth, admin review).
 *
 * Integration points:
 *   - src/lib/auth.ts                                    → sendWelcomeEmail (createUser event)
 *   - src/app/api/admin/contributions/[id]/route.ts      → sendContributionApprovedEmail / sendContributionRejectedEmail
 *   - src/app/api/billing/webhook/route.ts               → sendUpgradeReceiptEmail (checkout.session.completed)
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
  name:  string | null | undefined;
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
    .header { background: #E8601F; padding: 24px 32px; }
    .header h1 { margin: 0; color: #ffffff; font-size: 20px; font-weight: 700; letter-spacing: -0.3px; }
    .body { padding: 32px; color: #1a202c; font-size: 15px; line-height: 1.6; }
    .body p { margin: 0 0 16px; }
    .body p:last-child { margin-bottom: 0; }
    .badge { display: inline-block; background: #fef3c7; color: #92400e; border-radius: 4px; padding: 2px 8px; font-size: 13px; font-weight: 600; }
    .footer { padding: 20px 32px; border-top: 1px solid #e2e8f0; font-size: 12px; color: #718096; }
  </style>
</head>
<body>
  <div class="wrapper">
    <div class="header"><h1>SkillOS</h1></div>
    <div class="body">${bodyHtml}</div>
    <div class="footer">SkillOS · Built in Nairobi, Kenya · <a href="https://founderskillos.xyz" style="color:#E8601F;">founderskillos.xyz</a></div>
  </div>
</body>
</html>`;
}

// ── Email functions ───────────────────────────────────────────────────────────

/**
 * Sent once when a user's account is first created (via Auth.js createUser event).
 */
export async function sendWelcomeEmail(user: EmailUser): Promise<void> {
  const resend = getResend();
  if (!resend || !user.email) return;

  const name = firstName(user);
  const subject = "Welcome to SkillOS";
  const html = htmlShell(subject, `
    <p>Hi ${name},</p>
    <p>Your SkillOS account is ready. You're on the <span class="badge">Free</span> plan — you can activate any ordinary-tier skill immediately.</p>
    <p>A few things worth knowing:</p>
    <ul>
      <li>Browse the <a href="https://founderskillos.xyz/skills" style="color:#E8601F;">skill registry</a> to find skills that match your domain.</li>
      <li>Use the <a href="https://founderskillos.xyz/dashboard" style="color:#E8601F;">dashboard</a> to manage workflows and connectors.</li>
      <li>Contribute a skill via the <a href="https://founderskillos.xyz/studio" style="color:#E8601F;">Skill Studio</a> — every accepted contribution is credited to you.</li>
    </ul>
    <p>Questions? Reply to this email or open an issue on <a href="https://github.com/Joshanihub/SkillOS" style="color:#E8601F;">GitHub</a>.</p>
  `);

  try {
    const { error } = await resend.emails.send({
      from:    FROM,
      to:      user.email,
      subject,
      html,
    });
    if (error) {
      process.stderr.write(`[Email] sendWelcomeEmail failed for ${user.email}: ${JSON.stringify(error)}\n`);
    }
  } catch (err) {
    process.stderr.write(`[Email] sendWelcomeEmail unexpected error: ${err instanceof Error ? err.message : String(err)}\n`);
  }
}

/**
 * Sent when an admin approves a skill contribution.
 */
export async function sendContributionApprovedEmail(
  user:      EmailUser,
  skillName: string,
): Promise<void> {
  const resend = getResend();
  if (!resend || !user.email) return;

  const name = firstName(user);
  const subject = `Your skill contribution was approved — ${skillName}`;
  const html = htmlShell(subject, `
    <p>Hi ${name},</p>
    <p>Great news — your skill contribution <strong>${skillName}</strong> has been reviewed and <strong>approved</strong>. It is now live in the SkillOS registry.</p>
    <p>Thank you for improving the platform. Your contribution is credited to your profile.</p>
    <p>You can view the published skill in the <a href="https://founderskillos.xyz/skills" style="color:#E8601F;">skill registry</a>.</p>
  `);

  try {
    const { error } = await resend.emails.send({
      from:    FROM,
      to:      user.email,
      subject,
      html,
    });
    if (error) {
      process.stderr.write(`[Email] sendContributionApprovedEmail failed for ${user.email}: ${JSON.stringify(error)}\n`);
    }
  } catch (err) {
    process.stderr.write(`[Email] sendContributionApprovedEmail unexpected error: ${err instanceof Error ? err.message : String(err)}\n`);
  }
}

/**
 * Sent when an admin rejects a skill contribution, with optional reviewer notes.
 */
export async function sendContributionRejectedEmail(
  user:        EmailUser,
  skillName:   string,
  reviewNotes: string | null | undefined,
): Promise<void> {
  const resend = getResend();
  if (!resend || !user.email) return;

  const name = firstName(user);
  const subject = `Update on your skill contribution — ${skillName}`;
  const notesBlock = reviewNotes
    ? `<p><strong>Reviewer notes:</strong></p><blockquote style="border-left:3px solid #e2e8f0;margin:0;padding:8px 16px;color:#4a5568;">${reviewNotes}</blockquote>`
    : `<p>No specific notes were left by the reviewer.</p>`;

  const html = htmlShell(subject, `
    <p>Hi ${name},</p>
    <p>Your skill contribution <strong>${skillName}</strong> was reviewed and was not accepted in its current form.</p>
    ${notesBlock}
    <p>You are welcome to revise and resubmit via the <a href="https://founderskillos.xyz/studio" style="color:#E8601F;">Skill Studio</a>. If you have questions about the feedback, reply to this email.</p>
  `);

  try {
    const { error } = await resend.emails.send({
      from:    FROM,
      to:      user.email,
      subject,
      html,
    });
    if (error) {
      process.stderr.write(`[Email] sendContributionRejectedEmail failed for ${user.email}: ${JSON.stringify(error)}\n`);
    }
  } catch (err) {
    process.stderr.write(`[Email] sendContributionRejectedEmail unexpected error: ${err instanceof Error ? err.message : String(err)}\n`);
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

  const name       = firstName(user);
  const planLabel  = plan.charAt(0).toUpperCase() + plan.slice(1);
  const subject    = `You're now on the SkillOS ${planLabel} plan`;
  const html = htmlShell(subject, `
    <p>Hi ${name},</p>
    <p>Your upgrade to the <span class="badge">${planLabel}</span> plan is confirmed. You now have access to premium skills, higher rate limits, and all plan features.</p>
    <p>${paymentProvider === "stripe" ? "Stripe will send its payment receipt separately." : "Paystack will provide the payment confirmation for this charge."} If you have billing questions, use the billing support form with your account email.</p>
    <p>Head to your <a href="https://founderskillos.xyz/dashboard" style="color:#E8601F;">dashboard</a> to start using your new plan.</p>
  `);

  try {
    const { error } = await resend.emails.send({
      from:    FROM,
      to:      user.email,
      subject,
      html,
    });
    if (error) {
      process.stderr.write(`[Email] sendUpgradeReceiptEmail failed for ${user.email}: ${JSON.stringify(error)}\n`);
    }
  } catch (err) {
    process.stderr.write(`[Email] sendUpgradeReceiptEmail unexpected error: ${err instanceof Error ? err.message : String(err)}\n`);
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
  const subject = `You are invited to join ${input.organizationName} on SkillOS`;
  const html = htmlShell(subject, `
    <p>Hi,</p>
    <p>${inviter} invited you to join <strong>${organization}</strong> as a ${role}.</p>
    <p><a href="${escapeHtml(input.acceptanceUrl)}" style="color:#E8601F;">Review and accept this invitation</a></p>
    <p>This invitation expires in seven days. If you were not expecting it, you can ignore this email.</p>
  `);

  try {
    const { error } = await resend.emails.send({ from: FROM, to: input.recipientEmail, subject, html });
    if (error) {
      process.stderr.write(`[Email] organization invitation delivery failed: ${error.name ?? "provider_error"}\n`);
      return "failed";
    }
    return "sent";
  } catch (error) {
    process.stderr.write(`[Email] organization invitation delivery failed: ${error instanceof Error ? error.name : "unknown"}\n`);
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

  const subject = `[SkillOS ${input.topic}] enquiry from ${input.senderName}`;
  const html = htmlShell(subject, `
    <p><strong>Topic:</strong> ${escapeHtml(input.topic)}</p>
    <p><strong>From:</strong> ${escapeHtml(input.senderName)} (${escapeHtml(input.senderEmail)})</p>
    <p><strong>Message:</strong></p>
    <p>${escapeHtml(input.message).replace(/\n/g, "<br />")}</p>
  `);

  try {
    const { error } = await resend.emails.send({ from: FROM, to: salesInbox, replyTo: input.senderEmail, subject, html });
    if (error) {
      process.stderr.write(`[Email] sales enquiry delivery failed: ${error.name ?? "provider_error"}\n`);
      return { inbox: "failed", autoReply: "not_attempted" };
    }
    return { inbox: "sent", autoReply: "not_attempted" };
  } catch (error) {
    process.stderr.write(`[Email] sales enquiry delivery failed: ${error instanceof Error ? error.name : "unknown"}\n`);
    return { inbox: "failed", autoReply: "not_attempted" };
  }
}
