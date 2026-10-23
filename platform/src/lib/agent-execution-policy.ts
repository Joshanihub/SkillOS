export const AGENT_EXECUTION_MAX_INPUT_CHARACTERS = 10_000;
export const AGENT_EXECUTION_MAX_MODEL_TOKENS = 8_192;
export const AGENT_EXECUTION_DATA_CLASSIFICATION = "internal" as const;

export class AgentExecutionPolicyError extends Error {
  constructor(message: string, readonly code: "EXTERNAL_PROCESSING_CONSENT_REQUIRED" | "INVALID_INPUT" | "INPUT_TOO_LARGE" | "INVALID_AGENT_CONFIGURATION") {
    super(message);
    this.name = "AgentExecutionPolicyError";
  }
}

export interface AgentExecutionConfiguration {
  model?: string;
  temperature?: number;
  maxTokens?: number;
}

export function validateAgentExecutionConfiguration(value: unknown): AgentExecutionConfiguration {
  if (value == null) return {};
  if (typeof value !== "object" || Array.isArray(value)) {
    throw new AgentExecutionPolicyError("Agent configuration must be a JSON object.", "INVALID_AGENT_CONFIGURATION");
  }
  const candidate = value as Record<string, unknown>;
  const allowedKeys = new Set(["model", "temperature", "maxTokens"]);
  if (Object.keys(candidate).some((key) => !allowedKeys.has(key))) {
    throw new AgentExecutionPolicyError("Agent configuration contains unsupported fields.", "INVALID_AGENT_CONFIGURATION");
  }
  if (candidate.model !== undefined && (typeof candidate.model !== "string" || !candidate.model.trim() || candidate.model.trim().length > 120)) {
    throw new AgentExecutionPolicyError("Model name must be a non-empty string of at most 120 characters.", "INVALID_AGENT_CONFIGURATION");
  }
  if (candidate.temperature !== undefined && (typeof candidate.temperature !== "number" || !Number.isFinite(candidate.temperature) || candidate.temperature < 0 || candidate.temperature > 1)) {
    throw new AgentExecutionPolicyError("Temperature must be a finite number from 0 to 1.", "INVALID_AGENT_CONFIGURATION");
  }
  if (candidate.maxTokens !== undefined && (typeof candidate.maxTokens !== "number" || !Number.isSafeInteger(candidate.maxTokens) || candidate.maxTokens < 1 || candidate.maxTokens > AGENT_EXECUTION_MAX_MODEL_TOKENS)) {
    throw new AgentExecutionPolicyError(`maxTokens must be a whole number from 1 to ${AGENT_EXECUTION_MAX_MODEL_TOKENS}.`, "INVALID_AGENT_CONFIGURATION");
  }
  return {
    ...(candidate.model !== undefined ? { model: (candidate.model as string).trim() } : {}),
    ...(candidate.temperature !== undefined ? { temperature: candidate.temperature as number } : {}),
    ...(candidate.maxTokens !== undefined ? { maxTokens: candidate.maxTokens as number } : {}),
  };
}

export interface AgentSeatAccessSubject {
  userId: string;
  orgId: string | null;
}

export interface AgentSeatMembership {
  role: string;
  joinedAt: Date | string | null;
}

export function canAccessAgentSeat(
  seat: AgentSeatAccessSubject,
  actorUserId: string,
  membership: AgentSeatMembership | null,
  privilegedOnly = false,
): boolean {
  if (!seat.orgId) return seat.userId === actorUserId;
  if (!membership?.joinedAt) return false;
  if (!privilegedOnly) return true;
  return membership.role === "owner" || membership.role === "admin";
}

export function validateAgentExecutionRequest(input: unknown, consentExternalProcessing: unknown): { serializedInput: string; dataClassification: typeof AGENT_EXECUTION_DATA_CLASSIFICATION } {
  if (consentExternalProcessing !== true) {
    throw new AgentExecutionPolicyError("Explicit consent to send this task to Anthropic is required. No run was queued.", "EXTERNAL_PROCESSING_CONSENT_REQUIRED");
  }
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw new AgentExecutionPolicyError("Agent execution input must be a JSON object.", "INVALID_INPUT");
  }

  let serializedInput: string;
  try {
    const serialized = JSON.stringify(input);
    if (typeof serialized !== "string") throw new Error("Input is not serializable.");
    serializedInput = serialized;
  } catch {
    throw new AgentExecutionPolicyError("Agent execution input must be valid JSON.", "INVALID_INPUT");
  }
  if (serializedInput.length > AGENT_EXECUTION_MAX_INPUT_CHARACTERS) {
    throw new AgentExecutionPolicyError(`Agent execution input exceeds ${AGENT_EXECUTION_MAX_INPUT_CHARACTERS} characters. No run was queued.`, "INPUT_TOO_LARGE");
  }

  return { serializedInput, dataClassification: AGENT_EXECUTION_DATA_CLASSIFICATION };
}
