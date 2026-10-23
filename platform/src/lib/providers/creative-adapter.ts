/**
 * Reserved interface for a governed creative provider.
 * No image, audio, or vector provider is currently wired into this package.
 * Requests fail before authorization, cost accounting, or evidence-receipt creation
 * so a placeholder cannot be recorded as a completed generation.
 */

export type CreativeCapability =
  | 'creative.generate'
  | 'asset.render'
  | 'prompt.optimize'
  | 'copy.draft'
  | 'format.convert';

export interface CreativeGenerationRequest {
  capability: CreativeCapability;
  prompt: string;
  assetType: 'image' | 'text' | 'audio' | 'vector';
  modelProvider: 'anthropic' | 'openai' | 'google' | 'mistral';
  modelId: string;
  estimatedCostUsd?: number;
}

export class CreativeProviderUnavailableError extends Error {
  readonly code = 'CREATIVE_PROVIDER_UNAVAILABLE';

  constructor() {
    super('Creative generation is unavailable because no real creative provider is configured.');
    this.name = 'CreativeProviderUnavailableError';
  }
}

export class CreativeAdapter {
  async executeCreativeTask(_request: CreativeGenerationRequest): Promise<never> {
    throw new CreativeProviderUnavailableError();
  }
}
