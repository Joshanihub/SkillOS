import type { SignedPassport } from "@/lib/agent-passport/types";

export type CloudCapability =
  | "telemetry.read"
  | "config.validate"
  | "dry_run.simulate"
  | "health.inspect"
  | "production.deploy"
  | "rollback.execute";

export interface CloudActionRequest {
  passport: SignedPassport;
  capability: CloudCapability;
  targetEnvironment: "development" | "staging" | "production";
  serviceName: string;
  configPayload?: Record<string, unknown>;
  approvalToken?: string;
}

export interface CloudActionResult {
  success: false;
  status: "UNAVAILABLE";
  reason: string;
  environment: CloudActionRequest["targetEnvironment"];
}

/**
 * No cloud provider execution client is configured in this adapter yet.
 * Authorization alone is not a cloud action, so this path fails closed and
 * emits no completed status or execution receipt.
 */
export class CloudAdapter {
  async executeCloudAction(request: CloudActionRequest): Promise<CloudActionResult> {
    return {
      success: false,
      status: "UNAVAILABLE",
      reason: "No cloud provider execution adapter is configured. No cloud action was attempted.",
      environment: request.targetEnvironment,
    };
  }
}
