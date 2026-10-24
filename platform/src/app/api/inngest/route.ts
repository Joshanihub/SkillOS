/**
 * platform/src/app/api/inngest/route.ts
 *
 * Serves the Inngest API endpoint for Next.js App Router.
 * Handles incoming Inngest webhooks and runs durable background functions.
 *
 * NOTIFICATION BUS (BQ-02):
 *   notificationDispatcher listens to "notification/send.email" events and
 *   handles transactional delivery with 3 retries + dead-letter capture.
 *   See: src/lib/inngest/functions/notification-dispatcher.ts
 *
 * KILL-SWITCH GOVERNANCE NOTIFICATIONS (Phase 10-A):
 *   killSwitchNotifier listens to "kill-switch/consensus.pending" events and
 *   fans out email alerts to all governance trustees, prompting them to cast
 *   their cryptographic votes before the proposal window expires.
 *   See: src/lib/inngest/functions/kill-switch-notify.ts
 */

import { serve } from "inngest/next";
import { inngest } from "@/lib/inngest/client";
import { workflowRunner } from "@/lib/inngest/functions/workflow-runner";
import { knowledgeIngest } from "@/lib/inngest/functions/knowledge-ingest";
import { scheduledRssIngest } from "@/lib/inngest/functions/rss-ingest";
import { founderKnowledgeMediaIngest } from "@/lib/inngest/functions/founder-knowledge-media";
import { connectorHealthCheck } from "@/lib/inngest/functions/connector-health-check";
import { knowledgeTtlCleanup } from "@/lib/inngest/functions/knowledge-ttl-cleanup";
import { assistantFeedbackTtlCleanup } from "@/lib/inngest/functions/assistant-feedback-ttl-cleanup";
import { apikeyExpiryCleanup } from "@/lib/inngest/functions/apikey-expiry-cleanup";
import { agentExecutionJob } from "@/lib/inngest/functions/agent-execution";
import { notificationDispatcher } from "@/lib/inngest/functions/notification-dispatcher";
import { syncModelIntelligence } from "@/lib/inngest/functions/sync-model-intelligence";
import { killSwitchNotifier } from "@/lib/inngest/functions/kill-switch-notify";

export const { GET, POST, PUT } = serve({
  client: inngest,
  functions: [
    workflowRunner,
    knowledgeIngest,
    founderKnowledgeMediaIngest,
    scheduledRssIngest,
    connectorHealthCheck,
    knowledgeTtlCleanup,
    assistantFeedbackTtlCleanup,
    apikeyExpiryCleanup,
    agentExecutionJob,
    // BQ-02: Async transactional email bus — decouples email I/O from HTTP handlers
    notificationDispatcher,
    // Living Skill: Daily model intelligence synchronizer
    syncModelIntelligence,
    // Phase 10-A: Kill-switch governance trustee alert fan-out
    killSwitchNotifier,
  ],
});
