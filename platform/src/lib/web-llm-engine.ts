/**
 * Browser-only WebGPU model execution and deterministic SDS structure checks.
 * Model files are fetched and cached by WebLLM; prompts passed to
 * generateLocalCompletion stay in this browser module and are not sent to a
 * SkillOS API by this code path.
 */

import { parse as parseYaml } from "yaml";
import {
  BODY_COMPONENT_KEYS,
  COMPONENT_LABELS,
  SDS_COMPONENT_HEADERS,
  type BodyComponentKey,
} from "./sds-spec-generated";

export const DEFAULT_LOCAL_MODEL_ID = "SmolLM2-360M-Instruct-q4f32_1-MLC";
const DEFAULT_MODEL_ID = DEFAULT_LOCAL_MODEL_ID;
const MAX_PROMPT_CHARACTERS = 12_000;
const DEFAULT_MAX_GENERATION_TOKENS = 512;
const MAX_GENERATION_TOKENS = 1_024;

export interface WebLLMConfig {
  modelId?: string;
  maxTokens?: number;
  temperature?: number;
}

export interface WebGPUReport {
  isAvailable: boolean;
  adapterName?: string;
  vendor?: string;
  architecture?: string;
  reason?: string;
}

export interface WebLLMEngineState {
  isReady: true;
  modelId: string;
  mode: "webgpu";
  estimatedVramMb: number | null;
}

export interface LocalCompletionResult {
  content: string;
  modelId: string;
  inputTokens: number | null;
  outputTokens: number | null;
  tokensUsed: number | null;
  latencyMs: number;
}

export interface ClientVerificationResult {
  validStructure: boolean;
  checksPassed: number;
  checksTotal: number;
  latencyMs: number;
  engineMode: "static_sds";
  findings: string[];
}

export type ModelLoadProgress = (progress: number, message: string) => void;

export class WebLLMUnavailableError extends Error {
  readonly code: "BROWSER_REQUIRED" | "WEBGPU_UNAVAILABLE" | "MODEL_NOT_FOUND" | "MODEL_LOAD_FAILED";

  constructor(
    code: WebLLMUnavailableError["code"],
    message: string,
    options?: ErrorOptions,
  ) {
    super(message, options);
    this.name = "WebLLMUnavailableError";
    this.code = code;
  }
}

interface BrowserGpuAdapterInfo {
  vendor?: string;
  architecture?: string;
  device?: string;
  description?: string;
}

interface BrowserGpuAdapter {
  info?: BrowserGpuAdapterInfo;
}

interface BrowserGpu {
  requestAdapter(): Promise<BrowserGpuAdapter | null>;
}

interface BrowserNavigator extends Navigator {
  gpu?: BrowserGpu;
}

type WebLLMRuntime = typeof import("@mlc-ai/web-llm");
type WebLLMEngine = import("@mlc-ai/web-llm").MLCEngineInterface;

let activeEngine: WebLLMEngine | null = null;
let activeModelId: string | null = null;
let runtimeQueue: Promise<void> = Promise.resolve();

export function getLoadedLocalModelId(): string | null {
  return activeModelId;
}

function enqueueEngineOperation<Result>(operation: () => Promise<Result>): Promise<Result> {
  const queuedOperation = runtimeQueue.then(operation);
  runtimeQueue = queuedOperation.then(() => undefined, () => undefined);
  return queuedOperation;
}

export function isWebGPUSupported(): boolean {
  if (typeof navigator === "undefined") return false;
  const browserNavigator = navigator as BrowserNavigator;
  return typeof browserNavigator.gpu?.requestAdapter === "function";
}

export async function getWebGPUCapabilities(): Promise<WebGPUReport> {
  if (!isWebGPUSupported()) {
    return {
      isAvailable: false,
      reason: "WebGPU is not available in this browser. Use a supported browser on a device with WebGPU enabled.",
    };
  }

  try {
    const adapter = await (navigator as BrowserNavigator).gpu!.requestAdapter();
    if (!adapter) {
      return { isAvailable: false, reason: "The browser did not provide a compatible WebGPU adapter." };
    }

    const info = adapter.info ?? {};
    return {
      isAvailable: true,
      adapterName: info.description || info.device || "WebGPU adapter",
      vendor: info.vendor,
      architecture: info.architecture,
    };
  } catch (error) {
    return {
      isAvailable: false,
      reason: error instanceof Error ? `WebGPU adapter discovery failed: ${error.name}` : "WebGPU adapter discovery failed.",
    };
  }
}

function validateModelOptions(config: WebLLMConfig): { modelId: string; maxTokens: number; temperature: number } {
  const modelId = config.modelId?.trim() || DEFAULT_MODEL_ID;
  const maxTokens = config.maxTokens ?? DEFAULT_MAX_GENERATION_TOKENS;
  const temperature = config.temperature ?? 0.2;

  if (!Number.isInteger(maxTokens) || maxTokens < 1 || maxTokens > MAX_GENERATION_TOKENS) {
    throw new RangeError(`maxTokens must be an integer between 1 and ${MAX_GENERATION_TOKENS}.`);
  }
  if (!Number.isFinite(temperature) || temperature < 0 || temperature > 2) {
    throw new RangeError("temperature must be a number between 0 and 2.");
  }

  return { modelId, maxTokens, temperature };
}

async function initializeModel(
  runtime: WebLLMRuntime,
  modelId: string,
  onProgress?: ModelLoadProgress,
): Promise<WebLLMEngineState> {
  const record = runtime.prebuiltAppConfig.model_list.find((candidate) => candidate.model_id === modelId);
  if (!record) {
    throw new WebLLMUnavailableError("MODEL_NOT_FOUND", `The requested local model is not included in the installed WebLLM catalog: ${modelId}.`);
  }

  try {
    activeEngine = await runtime.CreateMLCEngine(modelId, {
      initProgressCallback: (report) => onProgress?.(
        Math.max(0, Math.min(1, report.progress)),
        report.text,
      ),
    });
    activeModelId = modelId;
  } catch (error) {
    activeEngine = null;
    activeModelId = null;
    throw new WebLLMUnavailableError(
      "MODEL_LOAD_FAILED",
      "The local model could not be loaded. Check browser WebGPU support, available device memory, and network access for the first model download, then retry.",
      { cause: error },
    );
  }

  return {
    isReady: true,
    modelId,
    mode: "webgpu",
    estimatedVramMb: typeof record.vram_required_MB === "number" ? record.vram_required_MB : null,
  };
}

async function ensureModelLoaded(
  modelId: string,
  onProgress?: ModelLoadProgress,
): Promise<WebLLMEngineState> {
  if (typeof window === "undefined") {
    throw new WebLLMUnavailableError("BROWSER_REQUIRED", "Local WebGPU inference can only run in a browser window.");
  }
  if (!isWebGPUSupported()) {
    throw new WebLLMUnavailableError("WEBGPU_UNAVAILABLE", "This browser does not expose WebGPU; no model was loaded and no fallback was simulated.");
  }

  const runtime = await import("@mlc-ai/web-llm");
  const record = runtime.prebuiltAppConfig.model_list.find((candidate) => candidate.model_id === modelId);
  if (!record) {
    throw new WebLLMUnavailableError("MODEL_NOT_FOUND", `The requested local model is not included in the installed WebLLM catalog: ${modelId}.`);
  }

  if (activeEngine && activeModelId === modelId) {
    return {
      isReady: true,
      modelId,
      mode: "webgpu",
      estimatedVramMb: typeof record.vram_required_MB === "number" ? record.vram_required_MB : null,
    };
  }

  if (activeEngine) {
    await activeEngine.unload();
    activeEngine = null;
    activeModelId = null;
  }

  return initializeModel(runtime, modelId, onProgress);
}

/** Load the actual model once and serialize reloads to avoid duplicate GPU allocations. */
export async function initWebLLMEngine(
  config: WebLLMConfig = {},
  onProgress?: ModelLoadProgress,
): Promise<WebLLMEngineState> {
  const { modelId } = validateModelOptions(config);
  return enqueueEngineOperation(() => ensureModelLoaded(modelId, onProgress));
}

/** Generate text with the loaded browser model. Input is bounded and never logged here. */
export async function generateLocalCompletion(
  prompt: string,
  config: WebLLMConfig = {},
  onProgress?: ModelLoadProgress,
): Promise<LocalCompletionResult> {
  if (typeof prompt !== "string" || prompt.trim().length === 0) {
    throw new TypeError("Enter a prompt before running local inference.");
  }
  if (prompt.length > MAX_PROMPT_CHARACTERS) {
    throw new RangeError(`Prompt must be ${MAX_PROMPT_CHARACTERS} characters or fewer.`);
  }

  const { modelId, maxTokens, temperature } = validateModelOptions(config);
  return enqueueEngineOperation(async () => {
    await ensureModelLoaded(modelId, onProgress);
    if (!activeEngine || activeModelId !== modelId) {
      throw new WebLLMUnavailableError("MODEL_LOAD_FAILED", "The local model is no longer loaded. Load it again before retrying.");
    }

    const startedAt = performance.now();
    const completion = await activeEngine.chat.completions.create({
      messages: [{ role: "user", content: prompt }],
      max_tokens: maxTokens,
      temperature,
      stream: false,
    });
    const content = completion.choices[0]?.message.content;
    if (typeof content !== "string" || content.trim().length === 0) {
      throw new Error("The local model returned an empty completion.");
    }

    return {
      content,
      modelId,
      inputTokens: typeof completion.usage?.prompt_tokens === "number" ? completion.usage.prompt_tokens : null,
      outputTokens: typeof completion.usage?.completion_tokens === "number" ? completion.usage.completion_tokens : null,
      tokensUsed: typeof completion.usage?.total_tokens === "number" ? completion.usage.total_tokens : null,
      latencyMs: Math.max(0, Math.round(performance.now() - startedAt)),
    };
  });
}

export async function unloadWebLLMEngine(): Promise<void> {
  return enqueueEngineOperation(async () => {
    if (activeEngine) await activeEngine.unload();
    activeEngine = null;
    activeModelId = null;
  });
}

/** Check required SDS structure only. This does not assess meaning, safety, or quality. */
export async function executeClientSideSkillVerification(
  blueprintContent: string,
  _taskContext = "",
): Promise<ClientVerificationResult> {
  const startedAt = performance.now();
  const findings: string[] = [];
  const normalizedContent = blueprintContent.replace(/^\uFEFF/, "");
  const frontmatterMatch = normalizedContent.match(/^---\s*\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/);
  let metadataIsValid = false;

  if (!frontmatterMatch) {
    findings.push("YAML frontmatter block is missing or malformed.");
  } else {
    try {
      const metadata: unknown = parseYaml(frontmatterMatch[1], { maxAliasCount: 0 });
      if (metadata && typeof metadata === "object" && !Array.isArray(metadata)) {
        const fields = metadata as Record<string, unknown>;
        metadataIsValid = ["skillName", "version", "domain"].every((key) =>
          typeof fields[key] === "string" && fields[key].trim().length > 0,
        );
      }
      if (!metadataIsValid) findings.push("Frontmatter must define non-empty skillName, version, and domain fields.");
    } catch {
      findings.push("YAML frontmatter could not be parsed.");
    }
  }

  const body = frontmatterMatch ? normalizedContent.slice(frontmatterMatch[0].length) : normalizedContent;
  const presentComponents = BODY_COMPONENT_KEYS.filter((key: BodyComponentKey) => SDS_COMPONENT_HEADERS[key].test(body));
  const missingComponents = BODY_COMPONENT_KEYS.filter((key: BodyComponentKey) => !presentComponents.includes(key));

  for (const key of missingComponents) {
    findings.push(`Missing required SDS structure: ${COMPONENT_LABELS[key]}.`);
  }
  if (metadataIsValid) findings.push("Required metadata fields are present.");
  if (presentComponents.length === BODY_COMPONENT_KEYS.length) findings.push("All 12 required SDS body component headings are present.");

  const checksPassed = Number(metadataIsValid) + presentComponents.length;
  const checksTotal = BODY_COMPONENT_KEYS.length + 1;

  return {
    validStructure: checksPassed === checksTotal,
    checksPassed,
    checksTotal,
    latencyMs: Math.max(0, Math.round(performance.now() - startedAt)),
    engineMode: "static_sds",
    findings,
  };
}
