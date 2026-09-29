/**
 * platform/src/lib/inngest/client.ts
 *
 * BQ-01: Inngest client initialization for durable, serverless workflow execution.
 * Replaces in-process Next.js execution to prevent HTTP connection slot exhaustion.
 */

import { Inngest } from "inngest";

export const inngest = new Inngest({
  id: "SkillOS Labs Inc-platform",
  name: "SkillOS Labs Inc Platform",
});
