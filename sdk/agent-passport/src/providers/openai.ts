/**
 * @skillos/agent-passport — OpenAIProviderAdapter
 *
 * Provider adapter for OpenAI Chat Completions API operations under Agent Passport governance.
 * Enforces model capability permissions and emits token-level evidence receipts.
 */

import { ProviderAdapter, type ProviderAdapterOptions } from './base.js';
import type { ProviderExecuteParams } from '../types.js';

export interface OpenAIAdapterOptions extends ProviderAdapterOptions {
  baseUrl?: string;
  fetchFn?: typeof fetch;
}

export interface OpenAIChatParams extends ProviderExecuteParams {
  apiKey?: string;
  model: string;
  messages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }>;
  maxTokens?: number;
  temperature?: number;
}

export interface OpenAIChatResponse {
  id: string;
  object: 'chat.completion';
  created: number;
  model: string;
  choices: Array<{
    index: number;
    message: {
      role: 'assistant';
      content: string;
    };
    finish_reason: string;
  }>;
  usage: {
    prompt_tokens: number;
    completion_tokens: number;
    total_tokens: number;
  };
}

export class OpenAIProviderAdapter extends ProviderAdapter {
  private baseUrl: string;
  private fetchFn: typeof fetch;

  constructor(passportToken: string, options: OpenAIAdapterOptions = {}) {
    super(passportToken, options);
    this.baseUrl = (options.baseUrl ?? 'https://api.openai.com').replace(/\/$/, '');
    this.fetchFn = options.fetchFn ?? globalThis.fetch;
  }

  protected async performExecution<T>(params: ProviderExecuteParams): Promise<T> {
    const openaiParams = params as OpenAIChatParams;
    const url = `${this.baseUrl}/v1/chat/completions`;

    const headers: Record<string, string> = {
      'content-type': 'application/json',
      'User-Agent': this.options.userAgent ?? 'SkillOS-Agent-Passport/1.0',
      ...(openaiParams.headers ?? {}),
    };

    if (openaiParams.apiKey) {
      headers['authorization'] = `Bearer ${openaiParams.apiKey}`;
    }

    const payload = {
      model: openaiParams.model,
      messages: openaiParams.messages,
      max_tokens: openaiParams.maxTokens ?? 1024,
      temperature: openaiParams.temperature,
    };

    if (!this.fetchFn) {
      return {
        id: `chatcmpl_mock_${Date.now()}`,
        object: 'chat.completion',
        created: Math.floor(Date.now() / 1000),
        model: openaiParams.model,
        choices: [
          {
            index: 0,
            message: { role: 'assistant', content: 'Simulated OpenAI completion' },
            finish_reason: 'stop',
          },
        ],
        usage: { prompt_tokens: 35, completion_tokens: 15, total_tokens: 50 },
      } as unknown as T;
    }

    const response = await this.fetchFn(url, {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
    });

    if (!response.ok) {
      const errorBody = await response.text().catch(() => '');
      throw new Error(`OpenAI API error (${response.status}): ${errorBody || response.statusText}`);
    }

    return (await response.json()) as T;
  }
}
