/**
 * @skillos/agent-passport — ProviderAdapter Base Class
 *
 * Abstract foundation for tool- and API-level adapters that enforce
 * passport authorization boundaries and capture tamper-evident evidence receipts.
 */

import { AgentPassportClient } from '../client.js';
import type {
  ProviderExecuteParams,
  ProviderExecuteResult,
  EvidenceReceipt,
} from '../types.js';

export interface ProviderAdapterOptions {
  requestIp?: string;
  userAgent?: string;
  environment?: string;
  client?: AgentPassportClient;
}

export abstract class ProviderAdapter {
  protected passportToken: string;
  protected options: ProviderAdapterOptions;
  protected client: AgentPassportClient;

  constructor(passportToken: string, options: ProviderAdapterOptions = {}) {
    this.passportToken = passportToken;
    this.options = options;
    this.client = options.client ?? new AgentPassportClient();
  }

  /**
   * Executes a protected capability through the adapter.
   */
  public async execute<T = unknown>(params: ProviderExecuteParams): Promise<ProviderExecuteResult<T>> {
    const startedAt = new Date().toISOString();

    // 1. Evaluate authorization
    const authResult = await this.client.authorize({
      passport: this.passportToken,
      action: params.capability,
      resource: params.resource,
      intent: params.intent,
      context: {
        requestIp: this.options.requestIp,
        userAgent: this.options.userAgent,
      },
    });

    if (authResult.decision !== 'ALLOW') {
      const evidence = this.client.generateReceipt({
        decisionId: authResult.decisionId,
        passportJti: authResult.passportJti,
        capability: params.capability,
        resource: params.resource,
        intent: params.intent,
        decision: authResult.decision,
        outcome: 'NOT_EXECUTED',
        requestData: { params, options: this.options },
        responseData: { reason: authResult.reason },
        startedAt,
      });

      return {
        success: false,
        evidence,
        error: {
          code: `AUTH_${authResult.decision}`,
          message: authResult.reason ?? `Action not permitted: ${authResult.decision}`,
        },
      };
    }

    // 2. Perform provider-specific execution
    try {
      const data = await this.performExecution<T>(params);
      const completedAt = new Date().toISOString();

      const evidence = this.client.generateReceipt({
        decisionId: authResult.decisionId,
        passportJti: authResult.passportJti,
        capability: params.capability,
        resource: params.resource,
        intent: params.intent,
        decision: 'ALLOW',
        outcome: 'COMPLETED',
        requestData: { params },
        responseData: data,
        startedAt,
        completedAt,
      });

      return {
        success: true,
        data,
        evidence,
      };
    } catch (err) {
      const completedAt = new Date().toISOString();
      const errorMessage = err instanceof Error ? err.message : String(err);

      const evidence = this.client.generateReceipt({
        decisionId: authResult.decisionId,
        passportJti: authResult.passportJti,
        capability: params.capability,
        resource: params.resource,
        intent: params.intent,
        decision: 'ALLOW',
        outcome: 'FAILED',
        requestData: { params },
        responseData: { error: errorMessage },
        startedAt,
        completedAt,
      });

      return {
        success: false,
        evidence,
        error: {
          code: 'EXECUTION_FAILED',
          message: errorMessage,
        },
      };
    }
  }

  /**
   * Subclasses implement the actual downstream API call.
   */
  protected abstract performExecution<T>(params: ProviderExecuteParams): Promise<T>;
}
