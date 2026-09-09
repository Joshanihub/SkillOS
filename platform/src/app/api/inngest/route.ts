/**
 * platform/src/app/api/inngest/route.ts
 *
 * Serves the Inngest API endpoint for Next.js App Router.
 * Handles incoming Inngest webhooks and runs durable background functions.
 */

import { serve } from "inngest/next";
import { inngest } from "@/lib/inngest/client";
import { workflowRunner } from "@/lib/inngest/functions/workflow-runner";

export const { GET, POST, PUT } = serve({
  client: inngest,
  functions: [workflowRunner],
});
