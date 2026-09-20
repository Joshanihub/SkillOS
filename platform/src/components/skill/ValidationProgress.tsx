"use client";

import React from "react";
import {
  CheckCircle,
  SpinnerGap,
  XCircle,
  WarningCircle,
  Circle,
} from "@phosphor-icons/react";
import styles from "./ValidationProgress.module.css";

export const SDS_GATES = [
  "Identity & Metadata",
  "Purpose Statement",
  "Domain Classification",
  "Activation Conditions",
  "Knowledge Boundaries",
  "Reasoning Methodology",
  "Output Specification",
  "Quality Gates (20)",
  "Failure Mode Library (17+)",
  "Test Scenarios",
  "Ethics & Constraints",
  "Composability Contract",
  "Validation Record",
] as const;

export type GateStatus = "pending" | "validating" | "pass" | "fail" | "inconclusive";

export interface ValidationProgressProps {
  /** Record mapping gate index (0-12) or gate name to its current status */
  gateStatuses?: Record<number, GateStatus>;
  activeGateIndex?: number;
  className?: string;
}

/**
 * ValidationProgress — SDS Real-Time Validation Stepper (BUILD-DD)
 *
 * Visualizes deterministic and semantic validation across all 13 canonical SDS gates.
 * Uses Phosphor icons, zero emojis, and accessible progress semantics.
 */
export function ValidationProgress({
  gateStatuses = {},
  activeGateIndex = -1,
  className = "",
}: ValidationProgressProps) {
  const completedCount = Object.values(gateStatuses).filter(
    (s) => s === "pass"
  ).length;

  const progressPercent = Math.round((completedCount / SDS_GATES.length) * 100);

  return (
    <div
      className={`${styles.container} ${className}`}
      role="region"
      aria-label="SDS Specification Validation Progress"
    >
      <div className={styles.header}>
        <h4 className={styles.title}>SDS v1.1 Gate Verification</h4>
        <span className={styles.counter}>
          {completedCount} / {SDS_GATES.length} Gates Verified ({progressPercent}%)
        </span>
      </div>

      <div
        className={styles.progressBarTrack}
        role="progressbar"
        aria-valuenow={progressPercent}
        aria-valuemin={0}
        aria-valuemax={100}
      >
        <div
          className={styles.progressBarFill}
          style={{ width: `${progressPercent}%` }}
        />
      </div>

      <div className={styles.gateList}>
        {SDS_GATES.map((gateName, index) => {
          let status: GateStatus = gateStatuses[index] || "pending";
          if (status === "pending" && index === activeGateIndex) {
            status = "validating";
          }

          const statusClass =
            status === "pass"
              ? styles.statusPass
              : status === "validating"
              ? styles.statusValidating
              : status === "fail"
              ? styles.statusFail
              : status === "inconclusive"
              ? styles.statusInconclusive
              : styles.statusPending;

          return (
            <div key={gateName} className={styles.gateItem}>
              <div className={styles.gateInfo}>
                <span className={styles.gateIndex}>
                  {String(index + 1).padStart(2, "0")}
                </span>
                <span className={styles.gateName}>{gateName}</span>
              </div>

              <div className={`${styles.statusIcon} ${statusClass}`} aria-hidden>
                {status === "pass" && <CheckCircle size={18} weight="fill" />}
                {status === "validating" && (
                  <SpinnerGap size={18} weight="bold" className={styles.spin} />
                )}
                {status === "fail" && <XCircle size={18} weight="fill" />}
                {status === "inconclusive" && (
                  <WarningCircle size={18} weight="fill" />
                )}
                {status === "pending" && <Circle size={18} weight="regular" />}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
