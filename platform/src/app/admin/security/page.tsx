"use client";

import { useState } from "react";
import Link from "next/link";
import {
  runComprehensiveWorkloadBenchmark,
  type ComprehensiveBenchmarkReport,
  type WorkloadClass,
  WORKLOAD_SLOS,
} from "@/lib/benchmark/webgpu-workload-benchmark";
import KillSwitchConsole from "./_components/KillSwitchConsole";
import ConsortiumPolicyEditor from "./_components/ConsortiumPolicyEditor";
import adminStyles from "../Admin.module.css";
import styles from "./SecurityPage.module.css";
import { ADMIN_NAV } from "../nav";

const SECURITY_LAWS = [
  {
    law: "Law 1 — Monotonicity",
    desc: "Classification never downgrades. Effective output classification is strictly monotonic across all transforms.",
  },
  {
    law: "Law 2 — Zero Frontier Egress",
    desc: "Physical socket & HTTP interception guarantees exactly zero outbound requests reach frontier APIs on restricted data.",
  },
  {
    law: "Law 3 — Fail-Closed Metadata",
    desc: "Absence of classification metadata triggers an immediate fail-closed security error before connection attempts.",
  },
  {
    law: "Law 4 — No Trust Expansion",
    desc: "Components cannot gain broader egress rights when transitioning across layers, adapters, fallbacks, or processes.",
  },
] as const;

export default function AdminSecurityPage() {
  const [isRunning, setIsRunning] = useState(false);
  const [report, setReport] = useState<ComprehensiveBenchmarkReport | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleRunBenchmark = async () => {
    setIsRunning(true);
    setError(null);
    try {
      const result = await runComprehensiveWorkloadBenchmark();
      setReport(result);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to execute WebGPU benchmark");
    } finally {
      setIsRunning(false);
    }
  };

  return (
    <div className={adminStyles.adminLayout}>
      {/* Sidebar — matches all other admin pages */}
      <aside className={adminStyles.adminSidebar}>
        <p className={adminStyles.sidebarHeader}>Admin</p>
        <nav className={adminStyles.navMenu}>
          {ADMIN_NAV.map(({ href, icon: Icon, label }) => (
            <Link
              key={href}
              href={href}
              className={`${adminStyles.navLink} ${href === "/admin/security" ? adminStyles.navLinkActive : ""}`}
            >
              <span className={adminStyles.navIcon}><Icon size={17} aria-hidden="true" /></span>
              {label}
            </Link>
          ))}
        </nav>
      </aside>

      <div className={adminStyles.adminMain}>
        {/* ── Page Header ───────────────────────────────────────────────── */}
        <div className={adminStyles.pageHeader}>
          <h1 className={adminStyles.pageTitle}>Security Architecture &amp; WebGPU Benchmark</h1>
          <p className={adminStyles.pageSubtitle}>
            Live verification of the Egress Monotonicity Law, No Implicit Trust Expansion,
            and in-browser hardware benchmark for active promotion gate decisions.
          </p>
        </div>

        {/* ── Active Security Invariants ─────────────────────────────────── */}
        <section className={styles.section}>
          <h2 className={styles.sectionTitle}>Active Security Invariants &amp; Compliance Laws</h2>
          <div className={styles.invariantGrid}>
            {SECURITY_LAWS.map((item) => (
              <div key={item.law} className={styles.invariantCard}>
                <div className={styles.invariantLaw}>
                  <span aria-hidden="true">✓</span>
                  <span>{item.law}</span>
                </div>
                <p className={styles.invariantDesc}>{item.desc}</p>
              </div>
            ))}
          </div>
        </section>

        {/* ── WebGPU Hardware Benchmark ──────────────────────────────────── */}
        <section className={styles.benchmarkCard}>
          <div className={styles.benchmarkHeader}>
            <div>
              <h2 className={styles.benchmarkTitle}>
                Multidimensional Promotion Gate: WebGPU Benchmark
              </h2>
              <p className={styles.benchmarkDesc}>
                Test device acceleration across Classification, Extraction, Guide Assistance, and Semantic Evaluation.
              </p>
            </div>
            <button
              type="button"
              className="btn btn--primary"
              onClick={handleRunBenchmark}
              disabled={isRunning}
              aria-busy={isRunning}
            >
              {isRunning ? "Benchmarking…" : "▶ Run WebGPU Hardware Benchmark"}
            </button>
          </div>

          {error && (
            <div className={styles.benchmarkError} role="alert">
              Benchmark Error: {error}
            </div>
          )}

          {report && (
            <div>
              <div className={styles.summaryGrid}>
                <div className={styles.summaryStatCard}>
                  <div className={styles.summaryStatLabel}>Hardware Adapter</div>
                  <div className={styles.summaryStatValue}>{report.hardwareAdapter}</div>
                </div>
                <div className={styles.summaryStatCard}>
                  <div className={styles.summaryStatLabel}>WebGPU Available</div>
                  <div
                    className={`${styles.summaryStatValue} ${
                      report.hasWebGPU ? styles["summaryStatValue--pass"] : styles["summaryStatValue--warn"]
                    }`}
                  >
                    {report.hasWebGPU ? "Yes — Hardware Shader Accelerated" : "No — WASM Fallback Active"}
                  </div>
                </div>
                <div className={styles.summaryStatCard}>
                  <div className={styles.summaryStatLabel}>Average Quality Score</div>
                  <div className={styles.summaryStatValue}>{report.summary.averageQualityScore}%</div>
                </div>
                <div className={styles.summaryStatCard}>
                  <div className={styles.summaryStatLabel}>Average Generation Rate</div>
                  <div className={styles.summaryStatValue}>{report.summary.averageThroughput} tokens/sec</div>
                </div>
              </div>

              <p className={styles.workloadTitle}>Workload Class Breakdown</p>
              <div className={styles.workloadGrid}>
                {(Object.keys(report.results) as WorkloadClass[]).map((key) => {
                  const res = report.results[key];
                  const slo = WORKLOAD_SLOS[key];
                  return (
                    <div key={key} className={styles.workloadCard}>
                      <div className={styles.workloadCardHeader}>
                        <span className={styles.workloadName}>{key}</span>
                        <span className={res.passedSLO ? styles.sloPass : styles.sloFail}>
                          {res.promotionStatus}
                        </span>
                      </div>
                      <dl className={styles.workloadStats}>
                        <div className={styles.workloadStatRow}>
                          <dt className={styles.workloadStatKey}>Latency / Cold Start</dt>
                          <dd className={styles.workloadStatVal}>{res.inferenceLatencyMs}ms / {res.coldStartMs}ms</dd>
                        </div>
                        <div className={styles.workloadStatRow}>
                          <dt className={styles.workloadStatKey}>Memory Allocated</dt>
                          <dd className={styles.workloadStatVal}>{res.memoryMb} MB (SLO ≤ {slo.maxMemoryMb} MB)</dd>
                        </div>
                        <div className={styles.workloadStatRow}>
                          <dt className={styles.workloadStatKey}>Throughput</dt>
                          <dd className={styles.workloadStatVal}>{res.throughputTokensPerSec} tok/s</dd>
                        </div>
                        <div className={styles.workloadStatRow}>
                          <dt className={styles.workloadStatKey}>Task Quality Parity</dt>
                          <dd className={styles.workloadStatVal}>{res.qualityScore}% (SLO ≥ {slo.minQualityScore}%)</dd>
                        </div>
                      </dl>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </section>

        {/* ── Consortium Kill-Switch Console ─────────────────────────────── */}
        <KillSwitchConsole />

        {/* ── Consortium Policy & Trustee Quorum Editor ─────────────────── */}
        <ConsortiumPolicyEditor />
      </div>
    </div>
  );
}
