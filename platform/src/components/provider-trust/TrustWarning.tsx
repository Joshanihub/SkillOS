"use client";

import React from "react";
import { ShieldWarning, XCircle, ShieldCheck } from "@phosphor-icons/react";
import { ProviderTrustEnvelope } from "@/lib/provider-trust/types";
import styles from "./TrustWarning.module.css";

interface TrustWarningProps {
  envelope: ProviderTrustEnvelope;
  onProceed: (acknowledged: boolean) => void;
  onCancel: () => void;
}

/**
 * TrustWarning — Provider Trust Verification Modal (BUILD-CC)
 *
 * Renders an accessible security checkpoint when an unverified,
 * compromised, or quarantined provider is encountered.
 */
export function TrustWarning({ envelope, onProceed, onCancel }: TrustWarningProps) {
  const isBlocked = envelope.trustLevel === "COMPROMISED" || envelope.trustLevel === "QUARANTINED";

  return (
    <div className={styles.overlay} role="presentation">
      <div
        className={styles.modal}
        role="dialog"
        aria-modal="true"
        aria-labelledby="trust-warning-title"
      >
        <div className={styles.header}>
          {isBlocked ? (
            <XCircle size={32} weight="duotone" color="var(--error, #ef4444)" aria-hidden />
          ) : (
            <ShieldWarning size={32} weight="duotone" color="var(--warning, #f59e0b)" aria-hidden />
          )}
          <h3 id="trust-warning-title" className={styles.title}>
            {isBlocked ? `Provider Blocked (${envelope.trustLevel})` : "Unverified Provider Encountered"}
          </h3>
        </div>

        <p className={styles.description}>
          <strong>{envelope.providerName}</strong> has not been certified by SkillOS Labs Inc.
          {envelope.findings.length > 0 && ` ${envelope.findings.length} security finding(s) detected.`}
        </p>

        {envelope.findings.length > 0 && (
          <div className={styles.findingsList}>
            {envelope.findings.map((finding, idx) => {
              const severityClass = styles[`severity${finding.severity}`] || styles.severityINFO;
              return (
                <div key={idx} className={styles.findingItem}>
                  <span className={`${styles.findingBadge} ${severityClass}`}>
                    {finding.severity} · {finding.category}
                  </span>
                  <span>{finding.description}</span>
                </div>
              );
            })}
          </div>
        )}

        <div className={styles.warningBox}>
          {isBlocked ? (
            <span>
              This provider cannot be used with SkillOS Labs Inc until active security vulnerabilities,
              unauthorized endpoint routing, or prompt manipulation vectors are resolved.
            </span>
          ) : (
            <span>
              If this provider is compromised, it may attempt to alter model governance,
              leak environment variables, or execute unverified commands. By proceeding, you accept
              responsibility under the SkillOS Labs Inc Liability Transfer Protocol.
            </span>
          )}
        </div>

        <div className={styles.actions}>
          {!isBlocked ? (
            <>
              <button type="button" className={styles.btnCancel} onClick={onCancel}>
                <XCircle size={16} aria-hidden /> Cancel — Keep Me Safe
              </button>
              <button
                type="button"
                className={styles.btnProceed}
                onClick={() => onProceed(true)}
              >
                Proceed — I Accept Risk
              </button>
            </>
          ) : (
            <button type="button" className={styles.btnCancel} onClick={onCancel}>
              <ShieldCheck size={16} aria-hidden /> Return to Safety
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
