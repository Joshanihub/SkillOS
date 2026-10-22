export const AGENT_EXECUTION_CLAIMABLE_STATUSES = ["pending", "failed"] as const;

export function isAgentExecutionClaimable(status: string): boolean {
  return AGENT_EXECUTION_CLAIMABLE_STATUSES.some((claimableStatus) => claimableStatus === status);
}

/** A retry after an unclean worker exit must close a stale running record without replaying provider work. */
export function isInterruptedAgentExecutionRetry(status: string, attempt: number): boolean {
  return status === "running" && Number.isInteger(attempt) && attempt > 0;
}

export function isAgentPauseAcknowledged(status: string, metadata: unknown): boolean {
  if (status !== "paused" || !metadata || typeof metadata !== "object" || Array.isArray(metadata)) {
    return false;
  }
  return typeof (metadata as Record<string, unknown>).pauseAcknowledgedAt === "string";
}

export function sanitizeAgentExecutionMetadata(metadata: unknown): Record<string, unknown> {
  if (!metadata || typeof metadata !== "object" || Array.isArray(metadata)) return {};
  const source = metadata as Record<string, unknown>;
  const sanitized: Record<string, unknown> = {};

  for (const field of ["skillName", "modelName", "pauseRequestedAt", "pauseAcknowledgedAt", "resumeRequestedAt"] as const) {
    const value = source[field];
    if (typeof value === "string") sanitized[field] = value.slice(0, 160);
  }

  const errorCode = source.errorCode;
  if (typeof errorCode === "string" && /^[A-Z0-9_]{1,64}$/.test(errorCode)) sanitized.errorCode = errorCode;

  for (const field of ["durationMs", "responseLength"] as const) {
    const value = source[field];
    if (typeof value === "number" && Number.isSafeInteger(value) && value >= 0) sanitized[field] = value;
  }

  if (Array.isArray(source.inputKeys)) {
    sanitized.inputKeys = source.inputKeys
      .filter((value): value is string => typeof value === "string")
      .slice(0, 50)
      .map((value) => value.slice(0, 64));
  }

  return sanitized;
}

export function sanitizeAgentExecutionLogs(logs: unknown): Array<Record<string, unknown>> {
  if (!Array.isArray(logs)) return [];
  return logs.slice(-200).flatMap((entry) => {
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) return [];
    const source = entry as Record<string, unknown>;
    const level = source.level;
    const message = source.message;
    if (
      typeof level !== "string" || !["info", "warn", "error", "debug"].includes(level) ||
      typeof message !== "string"
    ) return [];

    const normalizedMessage = message.replace(/\s+/g, " ").slice(0, 240);
    return [{
      timestamp: typeof source.timestamp === "string" ? source.timestamp.slice(0, 40) : null,
      level,
      message: /fail|error|exception|stack/i.test(normalizedMessage)
        ? "Execution encountered an error."
        : normalizedMessage,
      metadata: sanitizeAgentExecutionMetadata(source.metadata),
    }];
  });
}
