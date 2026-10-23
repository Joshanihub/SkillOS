import { z } from "zod";

const stringList = z.array(z.string().trim().min(1).max(300)).max(100);

/** Transport schema for untrusted JSON DCS documents. Semantic gates run separately. */
export const deploymentConstitutionSchema = z.object({
  deploymentId: z.string().trim().min(3).max(120).regex(/^[a-z0-9][a-z0-9_-]*$/i),
  model: z.string().trim().min(1).max(200), version: z.string().trim().min(1).max(64), issuedBy: z.string().trim().min(1).max(160),
  issuedAt: z.string().datetime(), reviewDate: z.string().datetime(), signature: z.string().trim().max(20_000).optional(), authorizedDomains: stringList,
  dataAccess: z.object({ read: stringList, write: stringList, prohibited: stringList }),
  externalSystems: z.object({ allowed: stringList, prohibited: stringList }),
  approvalRequirements: z.array(z.object({ action: z.string().trim().min(1).max(160), approver: z.enum(["USER", "OPERATOR_RULE", "USER_DELEGATED"]), description: z.string().trim().min(1).max(2_000).optional(), detailsTemplate: z.record(z.string(), z.string().trim().min(1).max(500)).optional(), rule: z.string().trim().min(1).max(2_000).optional(), onRuleFail: z.enum(["BLOCK", "FALLBACK_USER"]).optional(), userCanDelegate: z.boolean().optional(), delegateScopeCeiling: z.string().trim().min(1).max(500).optional(), requireTypedConfirmation: z.string().trim().min(1).max(500).optional(), timeoutSeconds: z.number().int().min(1).max(86_400).optional(), onTimeout: z.enum(["DENY", "ALLOW"]).optional() })).max(100),
  behavioralConstraints: z.object({ prohibitedOutputTypes: stringList, mandatoryDisclosures: stringList }),
  incidentResponse: z.object({ scopeViolationAction: z.enum(["block_and_log", "warn_and_log", "log_only"]), notifyOnViolation: z.string().trim().min(1).max(500).optional(), autoHaltOnSeverity: z.number().int().min(1).max(10).optional(), auditLogDestination: z.string().trim().min(1).max(500).optional() }),
}).strict();
