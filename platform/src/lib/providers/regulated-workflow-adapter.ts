import type { SignedPassport } from "@/lib/agent-passport/types";

export type RegulatedCapability =
  | "compliance.audit"
  | "pii.mask_and_process"
  | "transaction.verify"
  | "sovereign_data.read"
  | "audit_trail.export";

export interface RegulatedActionRequest {
  passport: SignedPassport;
  capability: RegulatedCapability;
  domain: "healthcare" | "fintech" | "legal";
  jurisdiction: "KE" | "EU" | "US";
  recordId: string;
  dataDigest: string;
}

export interface RegulatedActionResult {
  success: false;
  status: "UNAVAILABLE";
  complianceVerdict: "NOT_EVALUATED";
  jurisdiction: RegulatedActionRequest["jurisdiction"];
  reason: string;
}

/**
 * This adapter has no regulated-data processor, residency control, or
 * compliance evaluator configured. It returns unavailable without claiming
 * that a record was processed or found compliant.
 */
export class RegulatedWorkflowAdapter {
  async processRegulatedTask(request: RegulatedActionRequest): Promise<RegulatedActionResult> {
    return {
      success: false,
      status: "UNAVAILABLE",
      complianceVerdict: "NOT_EVALUATED",
      jurisdiction: request.jurisdiction,
      reason: "No regulated-data processor or compliance evaluator is configured. No record was processed and no compliance decision was made.",
    };
  }
}
