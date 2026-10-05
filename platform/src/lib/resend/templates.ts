/**
 * platform/src/lib/resend/templates.ts
 *
 * Full suite of enterprise email templates for SkillOS Labs Inc.
 * Covers user onboarding, skill publishing lifecycle, subscriptions,
 * support triage, security alerts, team workforce, and ecosystem digests.
 */

import {
  escapeHtml,
  renderEnterpriseEmailShell,
  primaryButton,
  secondaryButton,
  calloutBlock,
  specTable,
} from "./email-shell";
import {
  WelcomeEmailPayload,
  SkillSubmittedPayload,
  SkillApprovedPayload,
  SkillRejectedPayload,
  UpgradeReceiptPayload,
  PaymentFailedPayload,
  TicketCreatedPayload,
  TicketResponsePayload,
  TicketResolvedPayload,
  ApiKeyCreatedPayload,
  AgentPassportSecurityPayload,
  OrgInvitationPayload,
  QuotaWarningPayload,
  SalesInquiryPayload,
  EmailRecipient,
} from "./types";

export interface RenderedEmail {
  subject: string;
  html: string;
  previewText: string;
}

// ── 1. Welcome / Account Activation ──────────────────────────────────────────
export function welcomeTemplate(p: WelcomeEmailPayload): RenderedEmail {
  const name = p.recipient.name?.split(" ")[0] || "there";
  const dashUrl = p.dashboardUrl || "https://founderskillos.xyz/dashboard";
  const docsUrl = p.docsUrl || "https://founderskillos.xyz/docs";

  const bodyHtml = `
    <h1 style="font-size: 24px; font-weight: 700; color: #0F172A; margin: 0 0 16px 0; letter-spacing: -0.02em;">
      Welcome to SkillOS, ${escapeHtml(name)}
    </h1>
    <p style="margin: 0 0 16px 0;">
      Your workspace is provisioned and ready. SkillOS Labs Inc is the open operating system for tier-graded, auditable AI skills that integrate directly with Claude, Cursor, Antigravity, and any MCP-compliant client.
    </p>

    ${calloutBlock("info", `
      <strong>Quick Start in 60 Seconds:</strong>
      <div style="margin-top: 8px; font-family: monospace; font-size: 13px; background: #0F172A; color: #F8FAFC; padding: 10px 14px; border-radius: 6px;">
        npx -y skillos-cli install
      </div>
    `)}

    <p style="margin: 0 0 16px 0;">
      Here is what you can do right now:
    </p>
    <ul style="padding-left: 20px; margin: 0 0 24px 0; color: #334155;">
      <li style="margin-bottom: 8px;"><strong>Browse 80+ Verified Skills:</strong> Explore healthcare, fintech, software architecture, and legal reasoning skills.</li>
      <li style="margin-bottom: 8px;"><strong>Connect Your IDE:</strong> Configure VS Code, Cursor, Windsurf, or Zed in one terminal command.</li>
      <li style="margin-bottom: 8px;"><strong>Skill Studio:</strong> Record and extract expert domain procedures into the 13-component SDS format.</li>
    </ul>

    ${primaryButton("Open Your Dashboard", dashUrl)}

    <p style="font-size: 13px; color: #64748B; margin-top: 24px;">
      Need assistance? Check out the <a href="${escapeHtml(docsUrl)}">Documentation</a> or visit our <a href="https://founderskillos.xyz/support">Help Center</a>.
    </p>
  `;

  return {
    subject: "Welcome to SkillOS — Your AI Skills Workspace is Ready",
    previewText: "Your SkillOS workspace is active. Connect your IDE and browse the open skill registry.",
    html: renderEnterpriseEmailShell({
      title: "Welcome to SkillOS",
      previewText: "Your workspace is ready.",
      bodyHtml,
    }),
  };
}

// ── 2. Skill Submission Acknowledged ──────────────────────────────────────────
export function skillSubmittedTemplate(p: SkillSubmittedPayload): RenderedEmail {
  const bodyHtml = `
    <h1 style="font-size: 22px; font-weight: 700; color: #0F172A; margin: 0 0 16px 0;">
      Skill Submitted for Certification
    </h1>
    <p>
      Thank you for submitting <strong>${escapeHtml(p.skillName)}</strong> (v${escapeHtml(p.version)}) to the SkillOS Open Registry.
    </p>
    <p>
      Our automated gate evaluation and peer review team verify each submission against the 13-component Skill Definition Standard (SDS) for safety, deterministic grounding, and schema validity.
    </p>

    ${specTable([
      { label: "Skill Name", value: p.skillName },
      { label: "Version", value: `v${p.version}`, isCode: true },
      { label: "Target Tier", value: `Tier ${p.tier}` },
      { label: "Slug", value: p.slug, isCode: true },
      { label: "Review Status", value: "Pending Evaluation" },
    ])}

    ${primaryButton("Track Review Status", p.reviewUrl)}

    <p style="font-size: 13px; color: #64748B;">
      Reviews typically complete within 24 to 48 hours. You will receive an email once the audit is finalized.
    </p>
  `;

  return {
    subject: `[Skill Review] Received: ${p.skillName} v${p.version}`,
    previewText: `Your skill ${p.skillName} has been submitted for verification.`,
    html: renderEnterpriseEmailShell({
      title: "Skill Submitted for Certification",
      bodyHtml,
    }),
  };
}

// ── 3. Skill Approved & Published ─────────────────────────────────────────────
export function skillApprovedTemplate(p: SkillApprovedPayload): RenderedEmail {
  const bodyHtml = `
    <div style="text-align: center; margin-bottom: 24px;">
      <span style="display: inline-block; padding: 4px 12px; border-radius: 9999px; background: #DCFCE7; color: #15803D; font-size: 12px; font-weight: 700; text-transform: uppercase;">
        ✓ Certified &amp; Published
      </span>
    </div>

    <h1 style="font-size: 22px; font-weight: 700; color: #0F172A; margin: 0 0 16px 0; text-align: center;">
      ${escapeHtml(p.skillName)} is Live in the Registry!
    </h1>
    <p>
      Congratulations! Your skill <strong>${escapeHtml(p.skillName)}</strong> (v${escapeHtml(p.version)}) has passed all 12 validation gates, met behavioral grounding benchmarks, and is now publicly discoverable in the SkillOS Marketplace.
    </p>

    ${specTable([
      { label: "Skill Name", value: p.skillName },
      { label: "Certified Tier", value: `Tier ${p.tier}` },
      { label: "Registry Slug", value: p.slug, isCode: true },
      { label: "Version", value: `v${p.version}`, isCode: true },
    ])}

    ${calloutBlock("success", `
      <strong>Activation Command for AI Agents:</strong>
      <div style="margin-top: 6px; font-family: monospace; font-size: 13px; background: #0F172A; color: #F8FAFC; padding: 10px 14px; border-radius: 6px;">
        ${escapeHtml(p.mcpCommand || `activate ${p.slug}`)}
      </div>
    `)}

    ${primaryButton("View in Public Registry", p.publishedUrl)}
  `;

  return {
    subject: `✓ Published: ${p.skillName} is live in the SkillOS Registry`,
    previewText: `Your skill ${p.skillName} is certified and available for activation.`,
    html: renderEnterpriseEmailShell({
      title: "Skill Certified & Published",
      bodyHtml,
    }),
  };
}

// ── 4. Skill Review Changes Requested ─────────────────────────────────────────
export function skillRejectedTemplate(p: SkillRejectedPayload): RenderedEmail {
  const violationsList = p.sdsViolations && p.sdsViolations.length > 0
    ? `<ul style="padding-left: 20px; margin: 10px 0;">${p.sdsViolations.map((v) => `<li>${escapeHtml(v)}</li>`).join("")}</ul>`
    : "";

  const bodyHtml = `
    <h1 style="font-size: 22px; font-weight: 700; color: #0F172A; margin: 0 0 16px 0;">
      Updates Required: ${escapeHtml(p.skillName)}
    </h1>
    <p>
      Our evaluation team reviewed your submission for <strong>${escapeHtml(p.skillName)}</strong>. Before this skill can be published to the public registry, a few changes are required:
    </p>

    ${calloutBlock("alert", `
      <strong>Reviewer Feedback:</strong>
      <p style="margin: 8px 0 0 0;">${escapeHtml(p.reason)}</p>
      ${violationsList}
    `)}

    <p>
      You can edit the skill manifest directly in Skill Studio and re-submit for automated re-validation at any time.
    </p>

    ${primaryButton("Open Skill in Studio", p.editUrl)}

    <p style="font-size: 13px; color: #64748B;">
      Have questions regarding SDS specifications? Join our community or reply directly to our engineering support team.
    </p>
  `;

  return {
    subject: `[Action Required] Updates requested for ${p.skillName}`,
    previewText: `Changes requested on your SkillOS skill submission.`,
    html: renderEnterpriseEmailShell({
      title: "Skill Review Feedback",
      bodyHtml,
    }),
  };
}

// ── 5. Subscription Upgrade Receipt ──────────────────────────────────────────
export function upgradeReceiptTemplate(p: UpgradeReceiptPayload): RenderedEmail {
  const bodyHtml = `
    <div style="text-align: center; margin-bottom: 24px;">
      <span style="display: inline-block; padding: 4px 12px; border-radius: 9999px; background: rgba(232, 96, 31, 0.15); color: #E8601F; font-size: 12px; font-weight: 700; text-transform: uppercase;">
        Payment Confirmed
      </span>
    </div>

    <h1 style="font-size: 22px; font-weight: 700; color: #0F172A; margin: 0 0 16px 0; text-align: center;">
      You're on the SkillOS ${escapeHtml(p.planName)} Plan
    </h1>
    <p>
      Thank you for subscribing to SkillOS Labs Inc. Your upgraded quota and premium features have been instantly activated across your workspace.
    </p>

    ${specTable([
      { label: "Plan", value: `${p.planName} (${p.interval === "year" ? "Annual" : "Monthly"})` },
      { label: "Amount Paid", value: `$${p.amountUsd} USD` },
      { label: "Invoice Number", value: p.invoiceNumber || "INV-LATEST", isCode: true },
      { label: "Next Billing Date", value: p.nextBillingDate || "30 days from today" },
    ])}

    <h3 style="font-size: 15px; font-weight: 700; margin: 24px 0 12px 0;">Unlocked in Your Workspace:</h3>
    <ul style="padding-left: 20px; margin: 0 0 24px 0; color: #334155;">
      <li style="margin-bottom: 6px;">200+ ordinary &amp; 20+ premium skill activations / day</li>
      <li style="margin-bottom: 6px;">Full access to 15+ external connectors (GitHub, Slack, Stripe, Notion, Neon)</li>
      <li style="margin-bottom: 6px;">Skill Studio AI extraction &amp; publishing suite</li>
      <li style="margin-bottom: 6px;">High-speed MCP proxy with 99.9% uptime SLA</li>
    </ul>

    ${primaryButton("Manage Subscription & Invoices", p.portalUrl || "https://founderskillos.xyz/dashboard/subscription")}
  `;

  return {
    subject: `Receipt: SkillOS ${p.planName} Subscription Activated ($${p.amountUsd})`,
    previewText: `Your payment has been processed and ${p.planName} features are active.`,
    html: renderEnterpriseEmailShell({
      title: "Subscription Confirmation",
      bodyHtml,
    }),
  };
}

// ── 6. Payment Failed / Dunning Notice ───────────────────────────────────────
export function paymentFailedTemplate(p: PaymentFailedPayload): RenderedEmail {
  const bodyHtml = `
    <h1 style="font-size: 22px; font-weight: 700; color: #991B1B; margin: 0 0 16px 0;">
      Action Required: Payment Failed
    </h1>
    <p>
      We were unable to process the recurring payment for your <strong>SkillOS ${escapeHtml(p.planName)}</strong> subscription ($${escapeHtml(String(p.amountDue))} USD).
    </p>

    ${calloutBlock("alert", `
      <strong>Service Interruption Notice:</strong>
      <p style="margin: 6px 0 0 0;">
        Your workspace quota remains active temporarily. Our payment gateway will automatically re-attempt the charge on <strong>${escapeHtml(p.nextAttemptDate || "the next 48 hours")}</strong>. If the retry fails, your account will be degraded to the Free tier.
      </p>
    `)}

    ${primaryButton("Update Payment Method", p.portalUrl || "https://founderskillos.xyz/dashboard/subscription")}

    <p style="font-size: 13px; color: #64748B;">
      If you believe this charge was declined in error, please contact your financial institution or reply to <a href="mailto:support@founderskillos.xyz">support@founderskillos.xyz</a>.
    </p>
  `;

  return {
    subject: `[Action Required] Payment failed for your SkillOS ${p.planName} plan`,
    previewText: "We were unable to process your subscription renewal. Update your payment method to avoid service interruption.",
    html: renderEnterpriseEmailShell({
      title: "Payment Failure Notice",
      bodyHtml,
    }),
  };
}

// ── 7. Support Ticket Created ────────────────────────────────────────────────
export function ticketCreatedTemplate(p: TicketCreatedPayload): RenderedEmail {
  const bodyHtml = `
    <h1 style="font-size: 22px; font-weight: 700; color: #0F172A; margin: 0 0 16px 0;">
      Support Ticket Received: #${escapeHtml(p.ticketNumber)}
    </h1>
    <p>
      We have received your support request regarding <strong>${escapeHtml(p.subject)}</strong>. Our engineering and technical triage team is reviewing your ticket.
    </p>

    ${specTable([
      { label: "Ticket Number", value: p.ticketNumber, isCode: true },
      { label: "Category", value: p.category },
      { label: "Priority Level", value: p.priority },
      { label: "Status", value: "Open & Assigned" },
    ])}

    ${calloutBlock("info", `
      <strong>Original Message:</strong>
      <p style="margin: 6px 0 0 0; font-style: italic;">${escapeHtml(p.messageSnippet)}</p>
    `)}

    ${primaryButton("View Ticket Thread", p.ticketUrl)}

    <p style="font-size: 13px; color: #64748B;">
      You will receive updates via email whenever an engineer or admin responds to this thread.
    </p>
  `;

  return {
    subject: `[Support #${p.ticketNumber}] Ticket Received: ${p.subject}`,
    previewText: `Your support ticket #${p.ticketNumber} has been logged.`,
    html: renderEnterpriseEmailShell({
      title: `Support Ticket #${p.ticketNumber}`,
      bodyHtml,
    }),
  };
}

// ── 8. Support Ticket Response / Triage ───────────────────────────────────────
export function ticketResponseTemplate(p: TicketResponsePayload): RenderedEmail {
  const bodyHtml = `
    <h1 style="font-size: 22px; font-weight: 700; color: #0F172A; margin: 0 0 16px 0;">
      New Reply on Ticket #${escapeHtml(p.ticketNumber)}
    </h1>
    <p>
      <strong>${escapeHtml(p.responderName)}</strong> (${escapeHtml(p.responderRole)}) has posted a response to your ticket regarding <em>${escapeHtml(p.subject)}</em>:
    </p>

    ${calloutBlock("info", `
      <blockquote style="margin: 0; padding: 0; color: #1E293B; font-size: 15px; line-height: 1.6;">
        ${escapeHtml(p.messageSnippet)}
      </blockquote>
    `)}

    ${primaryButton("Reply in Support Center", p.ticketUrl)}

    <p style="font-size: 13px; color: #64748B;">
      You can reply directly by clicking the button above or logging into your SkillOS Help Center.
    </p>
  `;

  return {
    subject: `[Support #${p.ticketNumber}] New Reply: ${p.subject}`,
    previewText: `${p.responderName} replied to your support ticket #${p.ticketNumber}`,
    html: renderEnterpriseEmailShell({
      title: `Reply on Support Ticket #${p.ticketNumber}`,
      bodyHtml,
    }),
  };
}

// ── 9. Support Ticket Resolved ───────────────────────────────────────────────
export function ticketResolvedTemplate(p: TicketResolvedPayload): RenderedEmail {
  const bodyHtml = `
    <div style="text-align: center; margin-bottom: 24px;">
      <span style="display: inline-block; padding: 4px 12px; border-radius: 9999px; background: #DCFCE7; color: #15803D; font-size: 12px; font-weight: 700; text-transform: uppercase;">
        ✓ Resolved
      </span>
    </div>

    <h1 style="font-size: 22px; font-weight: 700; color: #0F172A; margin: 0 0 16px 0; text-align: center;">
      Ticket #${escapeHtml(p.ticketNumber)} Has Been Resolved
    </h1>
    <p>
      Your support inquiry regarding <strong>${escapeHtml(p.subject)}</strong> has been marked as resolved by our technical team.
    </p>

    ${p.resolutionSummary ? calloutBlock("success", `<strong>Resolution Notes:</strong><p style="margin: 6px 0 0 0;">${escapeHtml(p.resolutionSummary)}</p>`) : ""}

    ${primaryButton("View Resolved Ticket", p.ticketUrl)}

    <p style="font-size: 13px; color: #64748B;">
      If you need further assistance with this issue, simply submit a new reply to re-open the thread automatically.
    </p>
  `;

  return {
    subject: `[Support #${p.ticketNumber}] Resolved: ${p.subject}`,
    previewText: `Your support ticket #${p.ticketNumber} has been marked as resolved.`,
    html: renderEnterpriseEmailShell({
      title: `Ticket #${p.ticketNumber} Resolved`,
      bodyHtml,
    }),
  };
}

// ── 10. Security: API Key Created ────────────────────────────────────────────
export function apiKeyCreatedTemplate(p: ApiKeyCreatedPayload): RenderedEmail {
  const bodyHtml = `
    <h1 style="font-size: 22px; font-weight: 700; color: #0F172A; margin: 0 0 16px 0;">
      Security Alert: New API Key Provisioned
    </h1>
    <p>
      A new programmatic API key has been generated in your SkillOS account.
    </p>

    ${specTable([
      { label: "Key Identifier", value: `${p.keyPrefix}...`, isCode: true },
      { label: "Key Name", value: p.keyName },
      { label: "Scopes", value: p.scopes.join(", ") },
      { label: "Created At", value: p.createdAt },
      { label: "IP Address", value: p.ipAddress || "Verified Session" },
    ])}

    ${calloutBlock("warning", `
      <strong>Did not request this key?</strong>
      <p style="margin: 6px 0 0 0;">
        If you did not authorize this action, immediately revoke the key in your dashboard and rotate your primary account credentials.
      </p>
    `)}

    ${primaryButton("Manage API Keys", p.dashboardUrl)}
  `;

  return {
    subject: `[Security Alert] New API key provisioned (${p.keyName})`,
    previewText: `A new API key (${p.keyName}) was created in your SkillOS account.`,
    html: renderEnterpriseEmailShell({
      title: "Security Notice: API Key Created",
      antiPhishingCode: "SKOS-SEC-AUTH",
      bodyHtml,
    }),
  };
}

// ── 11. Security: Agent Passport Alert ───────────────────────────────────────
export function agentPassportAlertTemplate(p: AgentPassportSecurityPayload): RenderedEmail {
  const actionLabels = {
    created: "New Agent Passport Minted",
    rotated: "Agent Cryptographic Keys Rotated",
    revoked: "Agent Passport Revoked",
    delegation_modified: "Autonomous Delegation Depth Changed",
  };

  const bodyHtml = `
    <h1 style="font-size: 22px; font-weight: 700; color: #0F172A; margin: 0 0 16px 0;">
      Agent Security: ${actionLabels[p.action]}
    </h1>
    <p>
      An administrative action was executed on Agent <strong>${escapeHtml(p.agentName)}</strong>.
    </p>

    ${specTable([
      { label: "Agent Name", value: p.agentName },
      { label: "Agent ID", value: p.agentId, isCode: true },
      { label: "Action Taken", value: actionLabels[p.action] },
      { label: "Initiator", value: p.actorHandle },
      { label: "Timestamp", value: p.timestamp },
    ])}

    ${primaryButton("Inspect Agent Audit Trail", p.passportUrl)}
  `;

  return {
    subject: `[Agent Passport] ${actionLabels[p.action]}: ${p.agentName}`,
    previewText: `Security event logged for Agent ${p.agentName}.`,
    html: renderEnterpriseEmailShell({
      title: "Agent Passport Security Notice",
      antiPhishingCode: "SKOS-PASS-GOV",
      bodyHtml,
    }),
  };
}

// ── 12. Organization Invitation ──────────────────────────────────────────────
export function orgInvitationTemplate(p: OrgInvitationPayload): RenderedEmail {
  const bodyHtml = `
    <h1 style="font-size: 22px; font-weight: 700; color: #0F172A; margin: 0 0 16px 0;">
      Join ${escapeHtml(p.orgName)} on SkillOS
    </h1>
    <p>
      <strong>${escapeHtml(p.inviterName)}</strong> has invited you to collaborate as an <strong>${escapeHtml(p.role)}</strong> on the <strong>${escapeHtml(p.orgName)}</strong> team.
    </p>

    ${calloutBlock("info", `
      <strong>Team Access Includes:</strong>
      <ul style="padding-left: 18px; margin: 8px 0 0 0;">
        <li>Shared team activation quotas (up to 500+ daily executions)</li>
        <li>Org-level private skills and proprietary SDS standards</li>
        <li>Unified connector authorization and audit trails</li>
      </ul>
    `)}

    ${primaryButton("Accept Invitation & Join Team", p.inviteUrl)}

    <p style="font-size: 13px; color: #64748B;">
      This invitation expires in ${p.expiresInDays || 7} days. If you do not wish to join, you can safely ignore this email.
    </p>
  `;

  return {
    subject: `Invitation: Join ${p.orgName} on SkillOS Labs Inc`,
    previewText: `${p.inviterName} has invited you to collaborate on ${p.orgName}.`,
    html: renderEnterpriseEmailShell({
      title: `Team Invitation: ${p.orgName}`,
      bodyHtml,
    }),
  };
}

// ── 13. Quota Warning (80% / 100% threshold) ─────────────────────────────────
export function quotaWarningTemplate(p: QuotaWarningPayload): RenderedEmail {
  const isFull = p.percentageUsed >= 100;
  const variant = isFull ? "alert" : "warning";
  const title = isFull ? "Daily Activation Limit Reached" : "80% of Daily Quota Utilized";

  const bodyHtml = `
    <h1 style="font-size: 22px; font-weight: 700; color: ${isFull ? "#991B1B" : "#D97706"}; margin: 0 0 16px 0;">
      ${title}
    </h1>
    <p>
      Your workspace has utilized <strong>${p.usedCount} of ${p.maxLimit}</strong> ${escapeHtml(p.metricName)} (${p.percentageUsed}%) for today.
    </p>

    ${calloutBlock(variant, `
      <strong>Quota Reset Timing:</strong>
      <p style="margin: 6px 0 0 0;">
        Daily quotas reset at 00:00 UTC (in <strong>${escapeHtml(p.resetDate)}</strong>). Subsequent execution requests may be throttled or queued until the cycle refreshes.
      </p>
    `)}

    <p>
      Need higher throughput for automated agent fleets or production pipelines? Upgrade to the Pro or Team plan for 10x-50x daily limits.
    </p>

    ${primaryButton("Upgrade Your Workspace Quota", p.upgradeUrl)}
  `;

  return {
    subject: `[Usage Alert] ${title} (${p.percentageUsed}%)`,
    previewText: `Your SkillOS workspace has reached ${p.percentageUsed}% of its daily quota.`,
    html: renderEnterpriseEmailShell({
      title,
      bodyHtml,
    }),
  };
}

// ── 14. Enterprise Sales Inquiry Confirmation ─────────────────────────────────
export function salesInquiryTemplate(p: SalesInquiryPayload): RenderedEmail {
  const bodyHtml = `
    <h1 style="font-size: 22px; font-weight: 700; color: #0F172A; margin: 0 0 16px 0;">
      Enterprise Consultation Request Received
    </h1>
    <p>
      Hi ${escapeHtml(p.senderName)},
    </p>
    <p>
      Thank you for your interest in SkillOS Enterprise. Our enterprise solutions engineering team has received your inquiry for <strong>${escapeHtml(p.companyName)}</strong>.
    </p>

    ${specTable([
      { label: "Company", value: p.companyName },
      { label: "Workforce Size", value: p.teamSize || "Not specified" },
      { label: "Estimated Volume", value: p.estimatedVolume || "Custom SLA" },
    ])}

    ${calloutBlock("info", `
      <strong>Summary of Your Requirement:</strong>
      <p style="margin: 6px 0 0 0; font-style: italic;">${escapeHtml(p.message)}</p>
    `)}

    <p>
      An enterprise specialist will reach out within one business day with customized pricing, architectural guidance on private VPC deployments, and SAML/SSO integration options.
    </p>

    ${primaryButton("Explore Enterprise Documentation", "https://founderskillos.xyz/docs")}
  `;

  return {
    subject: `SkillOS Enterprise Inquiry Confirmation: ${p.companyName}`,
    previewText: "We have received your enterprise inquiry and will be in touch shortly.",
    html: renderEnterpriseEmailShell({
      title: "Enterprise Inquiry Received",
      bodyHtml,
    }),
  };
}

// ── 15. Weekly Ecosystem & Intelligence Digest (Broadcast Template) ──────────
export function weeklyDigestTemplate(input: {
  recipient: EmailRecipient;
  weekDate: string;
  highlightedSkills: Array<{ name: string; tier: number; desc: string; slug: string }>;
  platformMetrics: { totalSkills: number; activations: string; activeAgents: number };
  digestUrl: string;
}): RenderedEmail {
  const skillCards = input.highlightedSkills.map((s) => `
    <div style="background: #F8FAFC; border: 1px solid #E2E8F0; border-radius: 8px; padding: 16px; margin-bottom: 12px;">
      <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px;">
        <strong style="font-size: 15px; color: #0F172A;">${escapeHtml(s.name)}</strong>
        <span style="font-size: 11px; padding: 2px 8px; border-radius: 4px; background: #FFF7ED; color: #C2410C; font-weight: 700;">Tier ${s.tier}</span>
      </div>
      <p style="margin: 0 0 10px 0; font-size: 13px; color: #64748B;">${escapeHtml(s.desc)}</p>
      <a href="https://founderskillos.xyz/skills/${escapeHtml(s.slug)}" style="font-size: 12px; font-weight: 700; color: #E8601F;">Inspect SDS Spec &rarr;</a>
    </div>
  `).join("");

  const bodyHtml = `
    <h1 style="font-size: 22px; font-weight: 700; color: #0F172A; margin: 0 0 12px 0;">
      SkillOS Intelligence Digest · ${escapeHtml(input.weekDate)}
    </h1>
    <p>
      Here is your weekly summary of newly certified AI skills, ecosystem performance benchmarks, and platform updates.
    </p>

    ${specTable([
      { label: "Active Skills in Registry", value: String(input.platformMetrics.totalSkills) },
      { label: "Total Skill Activations", value: input.platformMetrics.activations },
      { label: "Connected Agent Fleet", value: String(input.platformMetrics.activeAgents) },
    ])}

    <h3 style="font-size: 16px; font-weight: 700; margin: 24px 0 12px 0;">Featured Skills of the Week:</h3>
    ${skillCards}

    ${primaryButton("Explore Full Ecosystem", input.digestUrl)}
  `;

  return {
    subject: `SkillOS Intelligence Digest (${input.weekDate})`,
    previewText: `Discover this week's new verified skills, platform milestones, and architecture specs.`,
    html: renderEnterpriseEmailShell({
      title: `Intelligence Digest · ${input.weekDate}`,
      bodyHtml,
    }),
  };
}
