/**
 * lib/email.ts — Email Notification Stubs
 *
 * TODO (Phase 7): Wire these to Resend (https://resend.com).
 *
 * To activate:
 *   1. npm install resend
 *   2. Add to .env.local:
 *        RESEND_API_KEY=re_...
 *        RESEND_FROM_EMAIL=noreply@skillos.dev
 *   3. Uncomment the Resend implementation below.
 *   4. Verify your sending domain in the Resend dashboard.
 *
 * Integration points (already called — just needs Resend wired):
 *   - platform/src/lib/auth.ts              → sendWelcomeEmail in events.createUser
 *   - platform/src/app/api/admin/contributions/[id]/route.ts
 *                                            → sendContributionApprovedEmail / sendContributionRejectedEmail
 *   - platform/src/app/api/billing/webhook/route.ts
 *                                            → sendUpgradeReceiptEmail on checkout.session.completed
 */

/* ── Uncomment when Resend is installed ─────────────────────────────────────
import { Resend } from "resend";

const resend = new Resend(process.env.RESEND_API_KEY);
const FROM   = process.env.RESEND_FROM_EMAIL ?? "noreply@skillos.dev";
────────────────────────────────────────────────────────────────────────────── */

export interface EmailUser {
  email: string | null | undefined;
  name:  string | null | undefined;
}

export async function sendWelcomeEmail(user: EmailUser): Promise<void> {
  if (!process.env.RESEND_API_KEY || !user.email) return;
  // TODO: implement with Resend
  process.stderr.write(`[Email stub] Would send welcome to ${user.email}\n`);
}

export async function sendContributionApprovedEmail(
  user:      EmailUser,
  skillName: string,
): Promise<void> {
  if (!process.env.RESEND_API_KEY || !user.email) return;
  // TODO: implement with Resend
  process.stderr.write(`[Email stub] Would notify ${user.email} — "${skillName}" approved\n`);
}

export async function sendContributionRejectedEmail(
  user:        EmailUser,
  skillName:   string,
  reviewNotes: string | null | undefined,
): Promise<void> {
  if (!process.env.RESEND_API_KEY || !user.email) return;
  // TODO: implement with Resend
  process.stderr.write(`[Email stub] Would notify ${user.email} — "${skillName}" rejected. Notes: ${reviewNotes}\n`);
}

export async function sendUpgradeReceiptEmail(
  user: EmailUser,
  plan: string,
): Promise<void> {
  if (!process.env.RESEND_API_KEY || !user.email) return;
  // TODO: implement with Resend
  process.stderr.write(`[Email stub] Would send receipt to ${user.email} — upgraded to ${plan}\n`);
}
