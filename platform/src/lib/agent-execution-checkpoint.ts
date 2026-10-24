export const AGENT_RESPONSE_CHECKPOINT_VERSION = 1;
const AGENT_RESPONSE_CHECKPOINT_TRANSITION_LIMIT = 8;

export interface AgentExecutionCheckpointSnapshot {
  status: string;
  metadata: unknown;
  output: unknown;
}

export interface AgentExecutionCheckpointUpdate {
  status: "success" | "paused" | "terminated";
  completedAt: Date | null;
  pausedReason?: string;
  output?: Record<string, unknown>;
  metadata: Record<string, unknown>;
}

export interface AgentExecutionCheckpointStore {
  read(executionId: string): Promise<AgentExecutionCheckpointSnapshot | null>;
  transition(
    executionId: string,
    expectedStatus: string,
    update: AgentExecutionCheckpointUpdate,
  ): Promise<boolean>;
}

export type AgentResponseCheckpoint =
  | { kind: "none" }
  | { kind: "valid"; output: Record<string, unknown>; checkpointedAt: string }
  | { kind: "invalid" };

export type AgentExecutionResponseCommit =
  | "completed"
  | "paused_checkpointed"
  | "terminated"
  | "already_finalized";

export class AgentExecutionCheckpointError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AgentExecutionCheckpointError";
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function metadataRecord(value: unknown): Record<string, unknown> {
  return isRecord(value) ? { ...value } : {};
}

export function readAgentResponseCheckpoint(metadata: unknown, output: unknown): AgentResponseCheckpoint {
  if (!isRecord(metadata) || !("responseCheckpointVersion" in metadata)) return { kind: "none" };

  const checkpointedAt = metadata.responseCheckpointedAt;
  if (
    metadata.responseCheckpointVersion !== AGENT_RESPONSE_CHECKPOINT_VERSION ||
    typeof checkpointedAt !== "string" ||
    !Number.isFinite(Date.parse(checkpointedAt)) ||
    !isRecord(output)
  ) {
    return { kind: "invalid" };
  }

  return { kind: "valid", output, checkpointedAt };
}

export async function commitAgentExecutionResponse(params: {
  executionId: string;
  output: Record<string, unknown>;
  metadata?: Record<string, unknown>;
  reusedCheckpoint?: boolean;
  store: AgentExecutionCheckpointStore;
  now?: () => Date;
}): Promise<AgentExecutionResponseCommit> {
  const now = params.now ?? (() => new Date());

  for (let attempt = 0; attempt < AGENT_RESPONSE_CHECKPOINT_TRANSITION_LIMIT; attempt += 1) {
    const execution = await params.store.read(params.executionId);
    if (!execution) throw new AgentExecutionCheckpointError("Execution disappeared before its model response was saved.");

    if (execution.status === "success") return "already_finalized";
    if (execution.status === "terminated") return "terminated";
    if (execution.status === "paused") {
      const checkpoint = readAgentResponseCheckpoint(execution.metadata, execution.output);
      if (checkpoint.kind === "valid") return "paused_checkpointed";
      throw new AgentExecutionCheckpointError("Execution was paused without a durable response checkpoint.");
    }
    if (execution.status !== "running" && execution.status !== "pausing" && execution.status !== "terminating") {
      throw new AgentExecutionCheckpointError("Execution changed to a state that cannot accept its model response.");
    }

    const timestamp = now().toISOString();
    const metadata = { ...metadataRecord(execution.metadata), ...params.metadata };

    if (execution.status === "running") {
      delete metadata.responseCheckpointVersion;
      delete metadata.responseCheckpointedAt;
      if (params.reusedCheckpoint) metadata.providerResponseResumedAt = timestamp;
      const changed = await params.store.transition(params.executionId, "running", {
        status: "success",
        completedAt: now(),
        output: params.output,
        metadata,
      });
      if (changed) return "completed";
      continue;
    }

    if (execution.status === "pausing") {
      metadata.pauseAcknowledgedAt = timestamp;
      metadata.responseCheckpointVersion = AGENT_RESPONSE_CHECKPOINT_VERSION;
      metadata.responseCheckpointedAt = timestamp;
      const changed = await params.store.transition(params.executionId, "pausing", {
        status: "paused",
        completedAt: null,
        pausedReason: "Pause acknowledged after the provider response was saved. Resume will reuse the saved response.",
        output: params.output,
        metadata,
      });
      if (changed) return "paused_checkpointed";
      continue;
    }

    const changed = await params.store.transition(params.executionId, "terminating", {
      status: "terminated",
      completedAt: now(),
      metadata,
    });
    if (changed) return "terminated";
  }

  throw new AgentExecutionCheckpointError("Execution state kept changing before its model response could be saved.");
}
