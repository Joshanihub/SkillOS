/**
 * @skillos/agent-passport — GitHubProviderAdapter
 *
 * Provider adapter for GitHub REST API operations under Agent Passport governance.
 */

import { ProviderAdapter, type ProviderAdapterOptions } from './base.js';
import type { ProviderExecuteParams } from '../types.js';

export interface GitHubAdapterOptions extends ProviderAdapterOptions {
  baseUrl?: string;
  fetchFn?: typeof fetch;
}

export interface GitHubExecuteParams extends ProviderExecuteParams {
  githubToken?: string;
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  endpoint?: string;
  payload?: unknown;
}

export class GitHubProviderAdapter extends ProviderAdapter {
  private baseUrl: string;
  private fetchFn: typeof fetch;

  constructor(passportToken: string, options: GitHubAdapterOptions = {}) {
    super(passportToken, options);
    this.baseUrl = (options.baseUrl ?? 'https://api.github.com').replace(/\/$/, '');
    this.fetchFn = options.fetchFn ?? globalThis.fetch;
  }

  protected async performExecution<T>(params: ProviderExecuteParams): Promise<T> {
    const ghParams = params as GitHubExecuteParams;
    const endpoint = ghParams.endpoint ?? '/';
    const method = ghParams.method ?? 'GET';
    const url = endpoint.startsWith('http') ? endpoint : `${this.baseUrl}${endpoint.startsWith('/') ? '' : '/'}${endpoint}`;

    const headers: Record<string, string> = {
      'Accept': 'application/vnd.github.v3+json',
      'User-Agent': this.options.userAgent ?? 'SkillOS-Agent-Passport/1.0',
      ...(ghParams.headers ?? {}),
    };

    if (ghParams.githubToken) {
      headers['Authorization'] = `Bearer ${ghParams.githubToken}`;
    }

    if (ghParams.payload && method !== 'GET') {
      headers['Content-Type'] = 'application/json';
    }

    // In testing or environments without real network access, handle simulated endpoints
    if (!this.fetchFn) {
      return {
        status: 200,
        simulated: true,
        endpoint,
        action: ghParams.capability,
      } as unknown as T;
    }

    const response = await this.fetchFn(url, {
      method,
      headers,
      body: ghParams.payload && method !== 'GET' ? JSON.stringify(ghParams.payload) : undefined,
    });

    if (!response.ok) {
      const errorBody = await response.text().catch(() => '');
      throw new Error(`GitHub API error (${response.status}): ${errorBody || response.statusText}`);
    }

    const contentType = response.headers.get('content-type') ?? '';
    if (contentType.includes('application/json')) {
      return (await response.json()) as T;
    }

    return (await response.text()) as unknown as T;
  }
}
