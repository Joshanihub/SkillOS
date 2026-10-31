/**
 * @skillos/agent-passport — AnthropicProviderAdapter
 *
 * Provider adapter for Anthropic Claude API operations under Agent Passport governance.
 * Enforces model capability permissions and emits token-level evidence receipts.
 */

import { ProviderAdapter, type ProviderAdapterOptions } from './base.js';
import type { ProviderExecuteParams } from '../types.js';

export interface AnthropicAdapterOptions extends ProviderAdapterOptions {
  baseUrl?: string;
  fetchFn?: typeof fetch;
}

export interface AnthropicMessageParams extends ProviderExecuteParams {
  apiKey?: string;
  model: string;
  messages: Array<{ role: 'user' | 'assistant'; content: string }>;
  system?: string;
  maxTokens?: number;
  temperature?: number;
}

export interface AnthropicMessageResponse {
  id: string;
  type: 'message';
  role: 'assistant';
  content: Array<{ type: 'text'; text: string }>;
  model: string;
  usage: {
    input_tokens: number;
    output_tokens: number;
  };
}

export class AnthropicProviderAdapter extends ProviderAdapter {
  private baseUrl: string;
  private fetchFn: typeof fetch;

  constructor(passportToken: string, options: AnthropicAdapterOptions = {}) {
    super(passportToken, options);
    this.baseUrl = (options.baseUrl ?? 'https://api.anthropic.com').replace(/\/$/, '');
    this.fetchFn = options.fetchFn ?? globalThis.fetch;
  }

  protected async performExecution<T>(params: ProviderExecuteParams): Promise<T> {
    const anthropicParams = params as AnthropicMessageParams;
    const url = `${this.baseUrl}/v1/messages`;

    const headers: Record<string, string> = {
      'content-type': 'application/json',
      'anthropic-version': '2023-06-01',
      'User-Agent': this.options.userAgent ?? 'SkillOS-Agent-Passport/1.0',
      ...(anthropicParams.headers ?? {}),
    };

    if (anthropicParams.apiKey) {
      headers['x-api-key'] = anthropicParams.apiKey;
    }

    const payload = {
      model: anthropicParams.model,
      messages: anthropicParams.messages,
      system: anthropicParams.system,
      max_tokens: anthropicParams.maxTokens ?? 1024,
      temperature: anthropicParams.temperature,
    };

    if (!this.fetchFn) {
      return {
        id: `msg_mock_${Date.now()}`,
        type: 'message',
        role: 'assistant',
        content: [{ type: 'text', text: 'Simulated Claude response' }],
        model: anthropicParams.model,
        usage: { input_tokens: 42, output_tokens: 18 },
      } as unknown as T;
    }

    const response = await this.fetchFn(url, {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
    });

    if (!response.ok) {
      const errorBody = await response.text().catch(() => '');
      throw new Error(`Anthropic API error (${response.status}): ${errorBody || response.statusText}`);
    }

    return (await response.json()) as T;
  }
}
