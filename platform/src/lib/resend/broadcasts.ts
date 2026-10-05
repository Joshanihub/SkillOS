/**
 * platform/src/lib/resend/broadcasts.ts
 *
 * Resend Broadcasts & Newsletter Dispatch Engine.
 * Allows engineering and operational leadership to dispatch platform-wide announcements,
 * breaking changelog digests, and security advisories with segmentation.
 */

import { Resend } from "resend";
import { renderEnterpriseEmailShell, primaryButton } from "./email-shell";
import { BroadcastCampaign } from "./types";

function getResend(): Resend | null {
  const key = process.env.RESEND_API_KEY;
  if (!key) return null;
  return new Resend(key);
}

const FROM = process.env.RESEND_FROM_EMAIL ?? "SkillOS Labs Inc. <noreply@founderskillos.xyz>";

export interface BroadcastDispatchResult {
  ok: boolean;
  campaignId: string;
  deliveredCount?: number;
  error?: string;
}

/**
 * Creates and dispatches a broadcast email campaign via Resend.
 */
export async function dispatchBroadcast(
  campaign: BroadcastCampaign,
  recipientEmails: string[]
): Promise<BroadcastDispatchResult> {
  const resend = getResend();
  if (!resend) {
    console.warn(`[Broadcast] Skipped '${campaign.title}' — RESEND_API_KEY not configured.`);
    return { ok: false, campaignId: campaign.id, error: "RESEND_API_KEY not configured" };
  }

  if (recipientEmails.length === 0) {
    return { ok: true, campaignId: campaign.id, deliveredCount: 0 };
  }

  const bodyHtml = `
    <h1 style="font-size: 24px; font-weight: 700; color: #0F172A; margin: 0 0 16px 0; letter-spacing: -0.02em;">
      ${campaign.title}
    </h1>
    <div style="font-size: 15px; line-height: 1.7; color: #334155; margin-bottom: 24px;">
      ${campaign.markdownContent}
    </div>
    ${campaign.ctaText && campaign.ctaUrl ? primaryButton(campaign.ctaText, campaign.ctaUrl) : ""}
  `;

  const html = renderEnterpriseEmailShell({
    title: campaign.title,
    previewText: campaign.previewText,
    bodyHtml,
  });

  // Batch recipients into chunks of 100 for Resend API constraints
  const CHUNK_SIZE = 100;
  let sentTotal = 0;

  try {
    for (let i = 0; i < recipientEmails.length; i += CHUNK_SIZE) {
      const chunk = recipientEmails.slice(i, i + CHUNK_SIZE);
      const batchPayload = chunk.map((email) => ({
        from: FROM,
        to: email,
        subject: campaign.subject,
        html,
      }));

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const response = await (resend as any).batch.send(batchPayload);
      if (response.error) {
        console.error(`[Broadcast] Chunk failed:`, response.error);
      } else {
        sentTotal += chunk.length;
      }
    }

    return { ok: true, campaignId: campaign.id, deliveredCount: sentTotal };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error(`[Broadcast] Unexpected failure on '${campaign.id}':`, msg);
    return { ok: false, campaignId: campaign.id, error: msg };
  }
}
