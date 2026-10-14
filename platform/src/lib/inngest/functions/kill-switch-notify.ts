/**
 * platform/src/lib/inngest/functions/kill-switch-notify.ts
 *
 * Kill-Switch Trustee Notification Function (Phase 10-A)
 * ──────────────────────────────────────────────────────
 * Fires whenever a consortium kill-switch order or deactivation proposal enters
 * PENDING_CONSENSUS, alerting all governance trustees so they can cast their
 * cryptographic votes before the proposal window expires.
 *
 * EVENT CONTRACT:
 *   name: "kill-switch/consensus.pending"
 *   data: KillSwitchConsensusPendingEvent (typed below)
 *
 * Delivery guarantees:
 *   - 3 automatic retries with exponential backoff (Inngest managed)
 *   - Fan-out: one isolated step per trustee — a bad address never blocks others
 *   - Dead-letter capture in Inngest event history (30-day retention)
 *   - Concurrency keyed per orderId — prevents duplicate fan-outs on rapid re-queues
 *   - Each email step is idempotent per trustee DID — safe to replay
 *
 * 3AM TEST: Dead-lettered events appear in Inngest UI with full payload.
 *   On-call engineer can replay individual trustee steps without code changes.
 *
 * SUCCESSOR TEST: To add a new consensus event type (e.g. quorum key rotation),
 *   emit "kill-switch/consensus.pending" with proposalType="KEY_ROTATION" and add
 *   a case in buildTrusteeAlertEmail() below.
 *
 * WIRING A TRUSTEE CONTACT EMAIL:
 *   Set env var: TRUSTEE_EMAIL_DID_SKILLOS_TRUSTEE_SECURITY_LEAD=ciso@company.com
 *   (DID is uppercased and all non-alphanumeric chars replaced with _)
 *   Or set KILL_SWITCH_TRUSTEE_EMAILS=email1@co.com,email2@co.com for staging fallback.
 */

import { inngest } from "../client";
import { Resend } from "resend";
import { listActiveTrustees } from "../../agent-passport/trustee-directory";
import {
  escapeHtml,
  renderEnterpriseEmailShell,
  primaryButton,
  calloutBlock,
} from "../../resend/email-shell";
import { resolveTrusteeContactEmail } from "../../agent-passport/consortium-registry-store";

// ── Event Payload Type ────────────────────────────────────────────────────────

export type KillSwitchProposalType =
  | "ACTIVATION"    // New freeze order entering PENDING_CONSENSUS
  | "DEACTIVATION"; // Deactivation proposal for an existing active freeze

export interface KillSwitchConsensusPendingEvent {
  /** Type of consensus proposal needing trustee votes */
  proposalType: KillSwitchProposalType;
  /** Kill switch order ID */
  orderId: string;
  /** Deactivation proposal ID (only present for DEACTIVATION proposals) */
  proposalId?: string;
  /** Scope of the freeze order */
  scope: "GLOBAL" | "CAPABILITY" | "AGENT" | "TENANT";
  /** Specific target being frozen (e.g. "financial.*", tenant ID, agent ID) */
  target: string;
  /** Human-readable justification for the operation */
  reason: string;
  /** Administrator or trustee who initiated the proposal */
  initiatedBy: string;
  /** Threshold M: how many signatures are required to approve */
  threshold: number;
  /** Pool size N: total trustees in the quorum */
  totalTrustees: number;
  /** How many valid signatures have already been collected */
  currentSignatureCount: number;
  /** Unix millisecond timestamp when the proposal window expires */
  expiresAt: number;
  /** Tenant ID — scopes the trustee lookup for tenant-specific proposals */
  tenantId?: string;
  /** Consortium ID for cross-tenant global orders */
  consortiumId?: string;
  /** Direct URL to the admin security console kill-switch panel */
  consoleUrl?: string;
}

// ── Inngest Function ──────────────────────────────────────────────────────────

export const killSwitchNotifier = inngest.createFunction(
  {
    id: "kill-switch-consensus-notifier",
    name: "Kill-Switch Consensus Pending Notifier",
    retries: 3,
    // Serialize per orderId: prevents duplicate fan-outs if the event fires rapidly
    concurrency: {
      limit: 1,
      key: "event.data.orderId",
    },
    triggers: [{ event: "kill-switch/consensus.pending" }],
  },
  async ({ event, step }) => {
    const data = event.data as KillSwitchConsensusPendingEvent;

    const apiKey = process.env.RESEND_API_KEY;
    if (!apiKey) {
      console.warn(
        `[KillSwitchNotifier] RESEND_API_KEY not configured. ` +
          `Skipping trustee notifications for order ${data.orderId}.`
      );
      return { skipped: true, reason: "unconfigured" };
    }

    // Resolve the current active trustee pool (tenant-scoped or global consortium)
    const trustees = await step.run("resolve-trustees", () =>
      listActiveTrustees(data.tenantId)
    );

    if (trustees.length === 0) {
      console.warn(
        `[KillSwitchNotifier] No active trustees for tenantId=${data.tenantId ?? "global"}. ` +
          `Cannot dispatch consensus alerts for order ${data.orderId}.`
      );
      return { skipped: true, reason: "no_trustees", orderId: data.orderId };
    }

    const resend = new Resend(apiKey);
    const FROM = process.env.RESEND_FROM_EMAIL ?? "noreply@founderskillos.xyz";
    const CONSOLE_URL =
      data.consoleUrl ??
      `${process.env.NEXT_PUBLIC_APP_URL ?? "https://founderskillos.xyz"}/admin/security`;

    const remaining = Math.max(0, data.threshold - data.currentSignatureCount);
    const expiresDate = new Date(data.expiresAt).toUTCString();

    // Fan-out: one isolated, idempotent step per trustee
    const deliveries: Array<{
      trusteeId: string;
      delivered: boolean;
      error?: string;
    }> = [];

    for (const trustee of trustees) {
      // Step ID must be unique and stable — keyed by DID so retries skip already-delivered trustees
      const stepId = `notify-${trustee.did.replace(/[^a-zA-Z0-9]/g, "-")}`;

      const delivery = await step.run(stepId, async () => {
        const recipientEmail = await resolveTrusteeContactEmail(
          trustee.did,
          data.consortiumId ?? data.tenantId
        );
        if (!recipientEmail) {
          console.warn(
            `[KillSwitchNotifier] No contact email for trustee ${trustee.did}. Skipping.`
          );
          return {
            trusteeId: trustee.did,
            delivered: false,
            error: "no_email_configured",
          };
        }

        const { subject, html } = buildTrusteeAlertEmail({
          data,
          trusteeName: trustee.name,
          trusteeRole: trustee.role,
          remaining,
          expiresDate,
          consoleUrl: CONSOLE_URL,
        });

        const { error } = await resend.emails.send({
          from: FROM,
          to: recipientEmail,
          subject,
          html,
        });

        if (error) {
          // Throw so Inngest retries just this trustee's step
          throw new Error(
            `[KillSwitchNotifier] Resend failure for trustee ${trustee.did}: ${JSON.stringify(error)}`
          );
        }

        console.log(
          `[KillSwitchNotifier] Dispatched ${data.proposalType} consensus alert ` +
            `to ${trustee.name} (${recipientEmail}) for order ${data.orderId}`
        );

        return { trusteeId: trustee.did, delivered: true };
      });

      deliveries.push(delivery);
    }

    const deliveredCount = deliveries.filter((d) => d.delivered).length;
    const failedCount = deliveries.filter((d) => !d.delivered).length;

    console.log(
      `[KillSwitchNotifier] Order ${data.orderId}: ` +
        `${deliveredCount}/${trustees.length} alerts delivered, ${failedCount} skipped.`
    );

    return {
      orderId: data.orderId,
      proposalType: data.proposalType,
      trusteesNotified: deliveredCount,
      trusteesFailed: failedCount,
      deliveries,
    };
  }
);

// ── Email Construction ────────────────────────────────────────────────────────

function buildTrusteeAlertEmail(params: {
  data: KillSwitchConsensusPendingEvent;
  trusteeName: string;
  trusteeRole: string;
  remaining: number;
  expiresDate: string;
  consoleUrl: string;
}): { subject: string; html: string } {
  const { data, trusteeName, trusteeRole, remaining, expiresDate, consoleUrl } = params;

  const isActivation = data.proposalType === "ACTIVATION";
  const actionVerb = isActivation ? "ACTIVATE FREEZE" : "LIFT FREEZE";
  const proposalKind = isActivation
    ? "Emergency Freeze Activation"
    : "Emergency Freeze Deactivation";
  const urgencyColor = isActivation ? "#DC2626" : "#D97706"; // red vs amber

  const scopeLabel =
    data.scope === "GLOBAL"
      ? "Entire Consortium (GLOBAL)"
      : data.scope === "TENANT"
      ? `Tenant: ${data.target}`
      : data.scope === "CAPABILITY"
      ? `Capability: ${data.target}`
      : `Agent: ${data.target}`;

  const subject = isActivation
    ? `⚠️ ACTION REQUIRED — Consortium Emergency Freeze Awaiting Your Vote [${data.orderId}]`
    : `🔓 ACTION REQUIRED — Freeze Deactivation Proposal Awaiting Your Vote [${
        data.proposalId ?? data.orderId
      }]`;

  const bodyHtml = `
    <h1 style="font-size: 22px; font-weight: 700; color: ${urgencyColor}; margin: 0 0 16px 0; letter-spacing: -0.02em;">
      ${escapeHtml(proposalKind)} — Trustee Vote Required
    </h1>

    <p style="margin: 0 0 16px 0; color: #334155;">
      Dear <strong>${escapeHtml(trusteeName)}</strong>
      <span style="color:#64748B;font-size:13px;"> (${escapeHtml(trusteeRole)})</span>,
    </p>

    <p style="margin: 0 0 16px 0;">
      A consortium security proposal has entered <strong>PENDING_CONSENSUS</strong> and requires
      your cryptographic authorization. The operation will not proceed until
      <strong>${data.threshold}-of-${data.totalTrustees}</strong> trustees have signed.
      <strong style="color:${urgencyColor};">${remaining} more signature${remaining !== 1 ? "s" : ""} needed.</strong>
    </p>

    ${calloutBlock(
      isActivation ? "warning" : "info",
      `
      <strong>Proposal Details</strong>
      <table style="width:100%;border-collapse:collapse;margin-top:10px;font-size:13px;line-height:1.6;">
        <tr>
          <td style="padding:3px 12px 3px 0;color:#64748B;white-space:nowrap;vertical-align:top;">Order ID</td>
          <td style="padding:3px 0;font-family:monospace;">${escapeHtml(data.orderId)}</td>
        </tr>
        ${
          data.proposalId
            ? `<tr>
          <td style="padding:3px 12px 3px 0;color:#64748B;white-space:nowrap;vertical-align:top;">Proposal ID</td>
          <td style="padding:3px 0;font-family:monospace;">${escapeHtml(data.proposalId)}</td>
        </tr>`
            : ""
        }
        <tr>
          <td style="padding:3px 12px 3px 0;color:#64748B;white-space:nowrap;vertical-align:top;">Operation</td>
          <td style="padding:3px 0;font-weight:700;color:${urgencyColor};">${escapeHtml(actionVerb)}</td>
        </tr>
        <tr>
          <td style="padding:3px 12px 3px 0;color:#64748B;white-space:nowrap;vertical-align:top;">Scope</td>
          <td style="padding:3px 0;">${escapeHtml(scopeLabel)}</td>
        </tr>
        <tr>
          <td style="padding:3px 12px 3px 0;color:#64748B;white-space:nowrap;vertical-align:top;">Reason</td>
          <td style="padding:3px 0;">${escapeHtml(data.reason)}</td>
        </tr>
        <tr>
          <td style="padding:3px 12px 3px 0;color:#64748B;white-space:nowrap;vertical-align:top;">Initiated by</td>
          <td style="padding:3px 0;">${escapeHtml(data.initiatedBy)}</td>
        </tr>
        <tr>
          <td style="padding:3px 12px 3px 0;color:#64748B;white-space:nowrap;vertical-align:top;">Progress</td>
          <td style="padding:3px 0;">${data.currentSignatureCount} of ${data.threshold} required (${remaining} still needed)</td>
        </tr>
        <tr>
          <td style="padding:3px 12px 3px 0;color:#64748B;white-space:nowrap;vertical-align:top;">Expires</td>
          <td style="padding:3px 0;color:#DC2626;font-weight:600;">${escapeHtml(expiresDate)}</td>
        </tr>
      </table>
    `
    )}

    <p style="margin: 20px 0 8px 0;">
      Open the Admin Security Console to review the full audit trail, inspect the proposal
      justification, and submit your cryptographic vote:
    </p>

    ${primaryButton(`Review & Vote — ${actionVerb}`, consoleUrl)}

    <p style="margin-top: 28px; font-size: 13px; color: #64748B; border-top: 1px solid #E2E8F0; padding-top: 16px;">
      <strong>Security notice:</strong> SkillOS will <em>never</em> ask you to share your
      private key by email. All signatures are submitted exclusively through the authenticated
      admin console. If you did not expect this proposal, contact your security lead immediately
      and do not click the button above.
    </p>

    <p style="margin-top: 12px; font-size: 12px; color: #94A3B8;">
      This alert was generated automatically by the SkillOS Consortium Kill-Switch Governance
      Protocol (Phase 10). The order remains
      <strong>${isActivation ? "INACTIVE" : "ACTIVE"}</strong> until ${data.threshold}-of-${
        data.totalTrustees
      } trustee votes are collected.
    </p>
  `;

  const html = renderEnterpriseEmailShell({
    title: subject,
    previewText: `${proposalKind} — ${remaining} more signature${remaining !== 1 ? "s" : ""} needed to ${isActivation ? "activate" : "lift"} the freeze on ${scopeLabel}.`,
    bodyHtml,
  });

  return { subject, html };
}

