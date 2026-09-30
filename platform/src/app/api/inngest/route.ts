/**
 * platform/src/app/api/inngest/route.ts
 *
 * Serves the Inngest API endpoint for Next.js App Router.
 * Handles incoming Inngest webhooks and runs durable background functions.
 */

import { serve } from "inngest/next";
import { inngest } from "@/lib/inngest/client";
import { workflowRunner } from "@/lib/inngest/functions/workflow-runner";
import { knowledgeIngest } from "@/lib/inngest/functions/knowledge-ingest";
import { scheduledRssIngest } from "@/lib/inngest/functions/rss-ingest";
import { founderKnowledgeMediaIngest } from "@/lib/inngest/functions/founder-knowledge-media";
import { connectorHealthCheck } from "@/lib/inngest/functions/connector-health-check";
import { knowledgeTtlCleanup } from "@/lib/inngest/functions/knowledge-ttl-cleanup";
import { apikeyExpiryCleanup } from "@/lib/inngest/functions/apikey-expiry-cleanup";
import { agentExecutionJob } from "@/lib/inngest/functions/agent-execution";

export const { GET, POST, PUT } = serve({
  client: inngest,
  functions: [
    workflowRunner,
    knowledgeIngest,
    founderKnowledgeMediaIngest,
    scheduledRssIngest,
    connectorHealthCheck,
    knowledgeTtlCleanup,
    apikeyExpiryCleanup,
    agentExecutionJob,
  ],
});
