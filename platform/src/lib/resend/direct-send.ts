/**
 * platform/src/lib/resend/direct-send.ts
 *
 * Direct Resend fallback for local dev / CI environments where
 * INNGEST_EVENT_KEY is not configured.
 *
 * This module is ONLY imported dynamically from email.ts when Inngest is absent.
 * Uses the same template registry as notification-dispatcher for identical output.
 *
 * OPERATOR NOTE: In production (INNGEST_EVENT_KEY set), this module is never loaded.
 */

import { Resend } from "resend";
import {
  welcomeTemplate,
  skillSubmittedTemplate,
  skillApprovedTemplate,
  skillApprovedPendingReleaseTemplate,
  skillRejectedTemplate,
  upgradeReceiptTemplate,
  paymentFailedTemplate,
  ticketCreatedTemplate,
  ticketResponseTemplate,
  ticketResolvedTemplate,
  apiKeyCreatedTemplate,
  agentPassportAlertTemplate,
  orgInvitationTemplate,
  quotaWarningTemplate,
  salesInquiryTemplate,
} from "./templates";

export async function dispatchDirectEmail(
  resend: Resend,
  from: string,
  templateKey: string,
  recipient: { email: string; name?: string | null },
  payload: Record<string, unknown>,
  antiPhishingCode?: string
): Promise<boolean> {
  const base = { recipient, antiPhishingCode, ...payload } as any;

  let rendered: { subject: string; html: string } | null = null;

  switch (templateKey) {
    case "welcome": rendered = welcomeTemplate(base); break;
    case "skill_submitted": rendered = skillSubmittedTemplate(base); break;
    case "skill_approved": rendered = skillApprovedTemplate(base); break;
    case "skill_approved_pending_release": rendered = skillApprovedPendingReleaseTemplate(base); break;
    case "skill_changes_requested": rendered = skillRejectedTemplate(base); break;
    case "upgrade_receipt": rendered = upgradeReceiptTemplate(base); break;
    case "payment_failed": rendered = paymentFailedTemplate(base); break;
    case "ticket_created": rendered = ticketCreatedTemplate(base); break;
    case "ticket_response": rendered = ticketResponseTemplate(base); break;
    case "ticket_resolved": rendered = ticketResolvedTemplate(base); break;
    case "api_key_created": rendered = apiKeyCreatedTemplate(base); break;
    case "agent_passport_security": rendered = agentPassportAlertTemplate(base); break;
    case "org_invitation": rendered = orgInvitationTemplate(base); break;
    case "quota_warning": rendered = quotaWarningTemplate(base); break;
    case "sales_inquiry": rendered = salesInquiryTemplate(base); break;
    default:
      console.warn(`[DirectSend] Unknown templateKey: "${templateKey}"`);
      return false;
  }

  if (!rendered) return false;

  const replyTo = typeof payload.replyTo === "string" ? payload.replyTo : undefined;

  const { error } = await resend.emails.send({
    from,
    to: recipient.email,
    subject: rendered.subject,
    html: rendered.html,
    ...(replyTo ? { replyTo } : {}),
  });

  if (error) {
    console.error(`[DirectSend] ${templateKey} to ${recipient.email}: ${JSON.stringify(error)}`);
    return false;
  }

  return true;
}
