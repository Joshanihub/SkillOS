import { auth } from "@/lib/auth";
import { getAgentSeat } from "@/lib/agent-coordinator";
import { readAgentExecutionAnomalyCounts } from "@/lib/agent-passport/anomaly-sentry-store";
import {
  createAnomalySentryGetHandler,
  createAnomalySentryPostHandler,
} from "@/lib/agent-passport/anomaly-sentry-route";

export const dynamic = "force-dynamic";

export const GET = createAnomalySentryGetHandler({
  authenticate: () => auth(),
  findAccessibleAgent: (agentId, userId) => getAgentSeat(agentId, userId),
  readExecutionCounts: readAgentExecutionAnomalyCounts,
});

export const POST = createAnomalySentryPostHandler();
