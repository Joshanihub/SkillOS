/**
 * Execution routing with truthful evidence and fail-closed egress decisions.
 * This server-side router does not treat a selected mode as proof that a
 * provider, private network, or browser isolation boundary was reached.
 */

import { generateLocalCompletion, executeClientSideSkillVerification, isWebGPUSupported } from "./web-llm-engine";
import { getModelAdapter, type ModelAdapter, type ModelResponse } from "./adapters";
import {
  EgressPolicyBoundary,
  type DataClassification,
  type TrustBoundary,
} from "./security/egress-policy-boundary";

const MAX_INFERENCE_INPUT_CHARACTERS = 64_000;
const MAX_ENTERPRISE_RESPONSE_BYTES = 1_000_000;
const ENTERPRISE_REQUEST_TIMEOUT_MS = 30_000;

export type ExecutionMode =
  | "MODE_0_NATIVE"
  | "DETERMINISTIC"
  | "LOCAL_WEBGPU"
  | "HOSTED"
  | "ENTERPRISE_PRIVATE"
  | "UNAVAILABLE";

export type DocumentSensitivity = DataClassification;

export interface ClientDeviceCapabilities {
  hasWebGPU: boolean;
  availableMemoryMb?: number;
}

export interface EnterpriseExecutionPolicy {
  forbidExternalEgress: boolean;
  privateEndpointUrl?: string;
  privateApiKey?: string;
}

export type NativeExecutor = (input: string) => Promise<string> | string;

export interface InferenceRoutingContext {
  task: string;
  skillName?: string;
  skillBlueprint?: string;
  documentSensitivity?: DocumentSensitivity;
  isOffline?: boolean;
  clientCapabilities?: ClientDeviceCapabilities;
  enterprisePolicy?: EnterpriseExecutionPolicy;
  requiresDeepReasoning?: boolean;
  isNativeCodeExecution?: boolean;
  nativeExecutor?: NativeExecutor;
}

export interface InferenceExecutionResult {
  mode: Exclude<ExecutionMode, "UNAVAILABLE">;
  content: string;
  /** Provider confidence is not supplied or independently calibrated. */
  confidenceScore: null;
  /** Zero for deterministic checks; model-reported counts for actual model calls. */
  tokensUsed: number | null;
  latencyMs: number;
  egress: {
    destination: TrustBoundary;
    policyAllowed: true;
  };
  evidence: {
    engine: string;
    type: "native_callback" | "static_structure_check" | "local_model_response" | "provider_response" | "configured_endpoint_response";
    observedAt: string;
  };
}

export class InferenceExecutionUnavailableError extends Error {
  readonly code = "INFERENCE_EXECUTION_UNAVAILABLE";

  constructor(message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = "InferenceExecutionUnavailableError";
  }
}

export interface InferenceExecutionDependencies {
  getHostedAdapter?: () => ModelAdapter;
  fetchEnterpriseEndpoint?: typeof fetch;
  generateLocalCompletion?: typeof generateLocalCompletion;
}

function isStructuralValidationTask(task: string): boolean {
  const normalizedTask = task.toLowerCase();
  return normalizedTask.includes("validate schema")
    || normalizedTask.includes("check structure")
    || normalizedTask.includes("verify manifest");
}

function normalizeClassification(ctx: InferenceRoutingContext): DocumentSensitivity {
  // Missing classification remains conservative; it is never promoted to public.
  return ctx.documentSensitivity ?? "internal";
}

function resolveAllowlistedEnterpriseEndpoint(ctx: InferenceRoutingContext): URL {
  const configuredEndpoint = ctx.enterprisePolicy?.privateEndpointUrl;
  if (!configuredEndpoint) {
    throw new InferenceExecutionUnavailableError("Enterprise private execution requires an explicitly configured endpoint.");
  }

  let endpoint: URL;
  try {
    endpoint = new URL(configuredEndpoint);
  } catch (error) {
    throw new InferenceExecutionUnavailableError("The configured enterprise inference endpoint is not a valid URL.", { cause: error });
  }

  const localDevelopmentHttp = process.env.NODE_ENV !== "production"
    && endpoint.protocol === "http:"
    && ["localhost", "127.0.0.1", "[::1]"].includes(endpoint.hostname);
  if (endpoint.protocol !== "https:" && !localDevelopmentHttp) {
    throw new InferenceExecutionUnavailableError("Enterprise inference endpoint must use HTTPS; HTTP is allowed only for localhost development.");
  }
  if (endpoint.username || endpoint.password || endpoint.search || endpoint.hash) {
    throw new InferenceExecutionUnavailableError("Enterprise inference endpoint cannot include credentials, query parameters, or a fragment.");
  }

  const allowedOrigins = (process.env.ENTERPRISE_INFERENCE_ALLOWED_ORIGINS ?? "")
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean)
    .map((origin) => {
      try {
        return new URL(origin).origin;
      } catch {
        return null;
      }
    })
    .filter((origin): origin is string => origin !== null);

  if (!allowedOrigins.includes(endpoint.origin)) {
    throw new InferenceExecutionUnavailableError("Enterprise inference endpoint origin is not in ENTERPRISE_INFERENCE_ALLOWED_ORIGINS.");
  }

  if (endpoint.pathname.endsWith("/chat/completions")) return endpoint;
  endpoint.pathname = `${endpoint.pathname.replace(/\/$/, "")}/chat/completions`;
  return endpoint;
}

function makeResult(
  input: Omit<InferenceExecutionResult, "confidenceScore" | "evidence"> & {
    engine: string;
    evidenceType: InferenceExecutionResult["evidence"]["type"];
  },
): InferenceExecutionResult {
  return {
    mode: input.mode,
    content: input.content,
    confidenceScore: null,
    tokensUsed: input.tokensUsed,
    latencyMs: input.latencyMs,
    egress: input.egress,
    evidence: {
      engine: input.engine,
      type: input.evidenceType,
      observedAt: new Date().toISOString(),
    },
  };
}

async function executeEnterpriseEndpoint(
  endpoint: URL,
  ctx: InferenceRoutingContext,
  input: string,
  signal: AbortSignal,
  fetchEnterpriseEndpoint: typeof fetch,
): Promise<{ content: string; model: string | null; tokensUsed: number | null }> {
  const headers: Record<string, string> = { "Content-Type": "application/json", Accept: "application/json" };
  if (ctx.enterprisePolicy?.privateApiKey) {
    headers.Authorization = `Bearer ${ctx.enterprisePolicy.privateApiKey}`;
  }

  const response = await fetchEnterpriseEndpoint(endpoint, {
    method: "POST",
    headers,
    redirect: "error",
    signal,
    body: JSON.stringify({
      messages: [
        { role: "system", content: "Execute the supplied task. State uncertainty and do not claim checks that were not performed." },
        { role: "user", content: input },
      ],
      temperature: 0.2,
    }),
  });

  const responseText = await response.text();
  if (responseText.length > MAX_ENTERPRISE_RESPONSE_BYTES) {
    throw new InferenceExecutionUnavailableError("Enterprise inference endpoint returned a response larger than the configured limit.");
  }
  if (!response.ok) {
    throw new InferenceExecutionUnavailableError(`Enterprise inference endpoint returned HTTP ${response.status}.`);
  }

  let payload: unknown;
  try {
    payload = JSON.parse(responseText);
  } catch (error) {
    throw new InferenceExecutionUnavailableError("Enterprise inference endpoint returned invalid JSON.", { cause: error });
  }

  if (!payload || typeof payload !== "object") {
    throw new InferenceExecutionUnavailableError("Enterprise inference endpoint response has an invalid shape.");
  }

  const body = payload as {
    model?: unknown;
    choices?: Array<{ message?: { content?: unknown } }>;
    usage?: { total_tokens?: unknown };
  };
  const content = body.choices?.[0]?.message?.content;
  if (typeof content !== "string" || content.trim().length === 0) {
    throw new InferenceExecutionUnavailableError("Enterprise inference endpoint returned no assistant content.");
  }

  return {
    content,
    model: typeof body.model === "string" ? body.model : null,
    tokensUsed: typeof body.usage?.total_tokens === "number" ? body.usage.total_tokens : null,
  };
}

export class InferenceRouter {
  static selectExecutionMode(ctx: InferenceRoutingContext): ExecutionMode {
    if (ctx.isNativeCodeExecution) return "MODE_0_NATIVE";
    if (isStructuralValidationTask(ctx.task)) return "DETERMINISTIC";

    const classification = normalizeClassification(ctx);
    const isSensitive = classification === "confidential" || classification === "restricted";

    if (ctx.enterprisePolicy?.forbidExternalEgress) {
      return ctx.enterprisePolicy.privateEndpointUrl ? "ENTERPRISE_PRIVATE" : "UNAVAILABLE";
    }
    if (isSensitive) {
      // This server router cannot attest browser isolation; the egress boundary will also deny it.
      return "UNAVAILABLE";
    }
    if (ctx.isOffline) {
      const hasGpu = ctx.clientCapabilities?.hasWebGPU ?? isWebGPUSupported();
      return hasGpu ? "LOCAL_WEBGPU" : "UNAVAILABLE";
    }
    return "HOSTED";
  }

  static async routeAndExecute(
    ctx: InferenceRoutingContext,
    input: string,
    dependencies: InferenceExecutionDependencies = {},
  ): Promise<InferenceExecutionResult> {
    if (typeof input !== "string" || input.trim().length === 0) {
      throw new TypeError("Inference input must be a non-empty string.");
    }
    if (input.length > MAX_INFERENCE_INPUT_CHARACTERS) {
      throw new RangeError(`Inference input must be ${MAX_INFERENCE_INPUT_CHARACTERS} characters or fewer.`);
    }

    const startedAt = Date.now();
    const mode = this.selectExecutionMode(ctx);
    if (mode === "UNAVAILABLE") {
      throw new InferenceExecutionUnavailableError("No execution mode satisfies the current privacy, provider, and device constraints.");
    }

    const sensitivity = normalizeClassification(ctx);
    let destination: TrustBoundary = "public_hosted_cloud";
    let enterpriseEndpoint: URL | null = null;
    let privateEndpointAllowlisted = false;

    if (mode === "MODE_0_NATIVE" || mode === "DETERMINISTIC" || mode === "LOCAL_WEBGPU") {
      destination = "local_device";
    } else if (mode === "ENTERPRISE_PRIVATE") {
      destination = "enterprise_vpc";
      enterpriseEndpoint = resolveAllowlistedEnterpriseEndpoint(ctx);
      privateEndpointAllowlisted = true;
    }

    EgressPolicyBoundary.assertEgressAllowed(sensitivity, destination, { privateEndpointAllowlisted });

    switch (mode) {
      case "MODE_0_NATIVE": {
        if (!ctx.nativeExecutor) {
          throw new InferenceExecutionUnavailableError("Native execution was selected, but no registered native executor was supplied.");
        }
        const content = await ctx.nativeExecutor(input);
        if (typeof content !== "string" || content.trim().length === 0) {
          throw new InferenceExecutionUnavailableError("The native executor returned no output.");
        }
        return makeResult({
          mode,
          content,
          tokensUsed: 0,
          latencyMs: Date.now() - startedAt,
          egress: { destination, policyAllowed: true },
          engine: "registered-native-executor",
          evidenceType: "native_callback",
        });
      }

      case "DETERMINISTIC": {
        const validation = await executeClientSideSkillVerification(ctx.skillBlueprint ?? input, ctx.task);
        const content = validation.validStructure
          ? `SDS structure check passed (${validation.checksPassed}/${validation.checksTotal} required structural checks). This does not assess meaning, safety, or runtime behavior.`
          : `SDS structure check failed (${validation.checksPassed}/${validation.checksTotal} required structural checks): ${validation.findings.join(" ")}`;
        return makeResult({
          mode,
          content,
          tokensUsed: 0,
          latencyMs: Date.now() - startedAt,
          egress: { destination, policyAllowed: true },
          engine: "SkillOS-SDS-structure-check",
          evidenceType: "static_structure_check",
        });
      }

      case "LOCAL_WEBGPU": {
        const completion = await (dependencies.generateLocalCompletion ?? generateLocalCompletion)(input);
        return makeResult({
          mode,
          content: completion.content,
          tokensUsed: completion.tokensUsed,
          latencyMs: Date.now() - startedAt,
          egress: { destination, policyAllowed: true },
          engine: completion.modelId,
          evidenceType: "local_model_response",
        });
      }

      case "ENTERPRISE_PRIVATE": {
        if (!enterpriseEndpoint) throw new InferenceExecutionUnavailableError("Enterprise endpoint validation did not complete.");
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), ENTERPRISE_REQUEST_TIMEOUT_MS);
        try {
          const endpointResult = await executeEnterpriseEndpoint(
            enterpriseEndpoint,
            ctx,
            input,
            controller.signal,
            dependencies.fetchEnterpriseEndpoint ?? fetch,
          );
          return makeResult({
            mode,
            content: endpointResult.content,
            tokensUsed: endpointResult.tokensUsed,
            latencyMs: Date.now() - startedAt,
            egress: { destination, policyAllowed: true },
            engine: endpointResult.model ?? `allowlisted-endpoint:${enterpriseEndpoint.host}`,
            evidenceType: "configured_endpoint_response",
          });
        } catch (error) {
          if (controller.signal.aborted) {
            throw new InferenceExecutionUnavailableError("Enterprise inference request exceeded the 30-second timeout.", { cause: error });
          }
          throw error;
        } finally {
          clearTimeout(timeoutId);
        }
      }

      case "HOSTED":
      default: {
        const rawAdapter = (dependencies.getHostedAdapter ?? getModelAdapter)();
        const guardedAdapter = EgressPolicyBoundary.wrapWithEgressGuard(rawAdapter, "public_hosted_cloud");
        const response: ModelResponse = await guardedAdapter.execute({
          messages: [
            {
              role: "system",
              content: "You are the SkillOS execution engine. Follow the supplied skill and task; state uncertainty and do not claim checks that were not performed.",
            },
            { role: "user", content: input },
          ],
          metadata: { classification: sensitivity },
          temperature: 0.2,
          maxTokens: 1_024,
        });

        return makeResult({
          mode: "HOSTED",
          content: response.content,
          tokensUsed: response.tokensUsed.total,
          latencyMs: Date.now() - startedAt,
          egress: { destination, policyAllowed: true },
          engine: `${rawAdapter.provider}:${response.model}`,
          evidenceType: "provider_response",
        });
      }
    }
  }
}
