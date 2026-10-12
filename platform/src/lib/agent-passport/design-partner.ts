/**
 * Design Partner Risk Assessment & Governance Profile Generator (Phase D - Item 5)
 *
 * Models the 4 measurable partner risks identified in the Governance Plane roadmap:
 * 1. unauthorized_publish (accidental/rogue deployment or public release)
 * 2. overspend (runaway API loops or unbounded compute consumption)
 * 3. data_disclosure (sensitive prompt/data egress across untrusted boundaries)
 * 4. untraceable_action (agent actions lacking verifiable cryptographic receipts)
 */

import { sha256 } from './crypto';

export type MeasurableRisk =
  | 'unauthorized_publish'
  | 'overspend'
  | 'data_disclosure'
  | 'untraceable_action';

export interface DesignPartnerProfileInput {
  organizationName: string;
  contactEmail: string;
  primaryRisk: MeasurableRisk;
  targetEnvironment: string;
  estimatedMonthlyCalls: number;
}

export interface DesignPartnerGovernanceProfile {
  partnerId: string;
  organizationName: string;
  registeredAt: string;
  primaryRisk: MeasurableRisk;
  recommendedPolicyBundle: string;
  mitigationConfig: {
    mandatoryApprovalCapabilities: string[];
    maxCostPerCallUsd: number;
    dailyBudgetUsd: number;
    networkIsolationRequired: boolean;
    evidenceRetentionDays: number;
    redactionRulesApplied: string[];
  };
  metricsToTrack: string[];
  profileDigest: string;
}

export async function createDesignPartnerProfile(
  input: DesignPartnerProfileInput
): Promise<DesignPartnerGovernanceProfile> {
  const registeredAt = new Date().toISOString();
  const partnerId = `ptnr_${await sha256(input.organizationName + input.contactEmail).then((h) => h.slice(0, 12))}`;

  let bundle = 'code_review';
  let approvalCaps: string[] = [];
  let maxCost = 0.50;
  let dailyBudget = 25.00;
  let netIsolation = false;
  let retentionDays = 365;
  let redactions: string[] = ['api_keys', 'bearer_tokens'];
  let metrics: string[] = [];

  switch (input.primaryRisk) {
    case 'unauthorized_publish':
      bundle = 'cloud_deployment';
      approvalCaps = ['production.deploy', 'content.publish', 'release.publish'];
      maxCost = 5.00;
      dailyBudget = 100.00;
      netIsolation = true;
      retentionDays = 730;
      metrics = [
        'unauthorized_mutation_block_rate',
        'approval_gate_latency_ms',
        'zero_unreviewed_production_pushes',
      ];
      break;

    case 'overspend':
      bundle = 'creative_generation';
      approvalCaps = ['budget.override', 'batch.unbounded'];
      maxCost = 0.25;
      dailyBudget = 15.00;
      netIsolation = false;
      retentionDays = 365;
      metrics = [
        'cost_anomaly_prevention_rate',
        'spend_deviation_from_cap_usd',
        'burn_rate_stability_score',
      ];
      break;

    case 'data_disclosure':
      bundle = 'research_intelligence';
      approvalCaps = ['external.export', 'bulk.download'];
      maxCost = 0.50;
      dailyBudget = 50.00;
      netIsolation = true;
      retentionDays = 730;
      redactions = ['api_keys', 'bearer_tokens', 'pii_names', 'national_ids', 'banking_details'];
      metrics = [
        'sensitive_pattern_interception_count',
        'sovereign_data_residency_compliance_pct',
        'zero_plaintext_leak_guarantee',
      ];
      break;

    case 'untraceable_action':
      bundle = 'code_review';
      approvalCaps = ['bypass.audit'];
      maxCost = 1.00;
      dailyBudget = 50.00;
      netIsolation = true;
      retentionDays = 1095; // 3 years
      metrics = [
        'receipt_cryptographic_verification_rate',
        'mean_time_to_investigate_incident_mins',
        'missing_evidence_zero_rate',
      ];
      break;
  }

  const rawDigest = `${partnerId}:${input.primaryRisk}:${bundle}:${registeredAt}`;
  const profileDigest = await sha256(rawDigest);

  return {
    partnerId,
    organizationName: input.organizationName,
    registeredAt,
    primaryRisk: input.primaryRisk,
    recommendedPolicyBundle: bundle,
    mitigationConfig: {
      mandatoryApprovalCapabilities: approvalCaps,
      maxCostPerCallUsd: maxCost,
      dailyBudgetUsd: dailyBudget,
      networkIsolationRequired: netIsolation,
      evidenceRetentionDays: retentionDays,
      redactionRulesApplied: redactions,
    },
    metricsToTrack: metrics,
    profileDigest,
  };
}
