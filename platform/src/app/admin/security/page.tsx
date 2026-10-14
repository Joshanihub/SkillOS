"use client";

import { useState } from "react";
import {
  runComprehensiveWorkloadBenchmark,
  type ComprehensiveBenchmarkReport,
  type WorkloadClass,
  WORKLOAD_SLOS,
} from "@/lib/benchmark/webgpu-workload-benchmark";
import KillSwitchConsole from "./_components/KillSwitchConsole";
import ConsortiumPolicyEditor from "./_components/ConsortiumPolicyEditor";
import styles from "../Admin.module.css";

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
    <div className={styles.container}>
      <header className={styles.header}>
        <div>
          <h1 className={styles.title}>Security Architecture & WebGPU Benchmark</h1>
          <p className={styles.subtitle}>
            Live verification of the Egress Monotonicity Law, No Implicit Trust Expansion, and in-browser hardware benchmark.
          </p>
        </div>
      </header>

      {/* Security Invariants Card */}
      <section style={{ marginBottom: "2rem" }}>
        <h2 style={{ fontSize: "1.25rem", fontWeight: 600, marginBottom: "1rem" }}>
          Active Security Invariants & Compliance Laws
        </h2>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))", gap: "1rem" }}>
          <div style={{ background: "var(--surface-2)", padding: "1.25rem", borderRadius: "10px", border: "1px solid var(--border-default)" }}>
            <div style={{ display: "flex", alignItems: "center", gap: "8px", fontWeight: 600, color: "var(--accent)" }}>
              <span>✓ Law 1: Monotonicity</span>
            </div>
            <p style={{ fontSize: "0.85rem", color: "var(--text-secondary)", marginTop: "0.5rem", lineHeight: 1.5 }}>
              Classification never downgrades. Effective output classification is strictly monotonic across all transforms.
            </p>
          </div>

          <div style={{ background: "var(--surface-2)", padding: "1.25rem", borderRadius: "10px", border: "1px solid var(--border-default)" }}>
            <div style={{ display: "flex", alignItems: "center", gap: "8px", fontWeight: 600, color: "var(--accent)" }}>
              <span>✓ Law 2: Zero Frontier Egress</span>
            </div>
            <p style={{ fontSize: "0.85rem", color: "var(--text-secondary)", marginTop: "0.5rem", lineHeight: 1.5 }}>
              Physical socket & HTTP interception guarantees exactly zero outbound requests reach frontier APIs on restricted data.
            </p>
          </div>

          <div style={{ background: "var(--surface-2)", padding: "1.25rem", borderRadius: "10px", border: "1px solid var(--border-default)" }}>
            <div style={{ display: "flex", alignItems: "center", gap: "8px", fontWeight: 600, color: "var(--accent)" }}>
              <span>✓ Law 3: Fail-Closed Metadata</span>
            </div>
            <p style={{ fontSize: "0.85rem", color: "var(--text-secondary)", marginTop: "0.5rem", lineHeight: 1.5 }}>
              Absence of classification metadata triggers an immediate fail-closed security error before connection attempts.
            </p>
          </div>

          <div style={{ background: "var(--surface-2)", padding: "1.25rem", borderRadius: "10px", border: "1px solid var(--border-default)" }}>
            <div style={{ display: "flex", alignItems: "center", gap: "8px", fontWeight: 600, color: "var(--accent)" }}>
              <span>✓ Law 4: No Trust Expansion</span>
            </div>
            <p style={{ fontSize: "0.85rem", color: "var(--text-secondary)", marginTop: "0.5rem", lineHeight: 1.5 }}>
              Components cannot gain broader egress rights when transitioning across layers, adapters, fallbacks, or processes.
            </p>
          </div>
        </div>
      </section>

      {/* WebGPU Hardware Benchmark Section */}
      <section style={{ background: "var(--surface-1)", padding: "1.5rem", borderRadius: "12px", border: "1px solid var(--border-default)" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "1rem" }}>
          <div>
            <h2 style={{ fontSize: "1.2rem", fontWeight: 600, margin: 0 }}>
              Multidimensional Promotion Gate: WebGPU Benchmark
            </h2>
            <p style={{ fontSize: "0.85rem", color: "var(--text-secondary)", marginTop: "0.25rem" }}>
              Test device acceleration across Classification, Extraction, Guide Assistance, and Semantic Evaluation.
            </p>
          </div>

          <button
            type="button"
            className="btn btn--primary"
            onClick={handleRunBenchmark}
            disabled={isRunning}
            style={{ display: "inline-flex", alignItems: "center", gap: "8px" }}
          >
            {isRunning ? "Benchmarking Device Compute..." : "▶ Run WebGPU Hardware Benchmark"}
          </button>
        </div>

        {error && (
          <div style={{ marginTop: "1rem", padding: "0.75rem 1rem", background: "rgba(239, 68, 68, 0.1)", border: "1px solid rgba(239, 68, 68, 0.3)", borderRadius: "8px", color: "#f87171", fontSize: "0.85rem" }}>
            Benchmark Error: {error}
          </div>
        )}

        {report && (
          <div style={{ marginTop: "1.5rem" }}>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: "1rem", marginBottom: "1.5rem" }}>
              <div style={{ background: "var(--surface-2)", padding: "1rem", borderRadius: "8px" }}>
                <div style={{ fontSize: "0.75rem", color: "var(--text-tertiary)" }}>Hardware Adapter</div>
                <div style={{ fontSize: "1rem", fontWeight: 600, marginTop: "4px" }}>{report.hardwareAdapter}</div>
              </div>
              <div style={{ background: "var(--surface-2)", padding: "1rem", borderRadius: "8px" }}>
                <div style={{ fontSize: "0.75rem", color: "var(--text-tertiary)" }}>WebGPU Available</div>
                <div style={{ fontSize: "1rem", fontWeight: 600, marginTop: "4px", color: report.hasWebGPU ? "var(--accent)" : "orange" }}>
                  {report.hasWebGPU ? "Yes (Hardware Shader Accelerated)" : "No (WASM Fallback Active)"}
                </div>
              </div>
              <div style={{ background: "var(--surface-2)", padding: "1rem", borderRadius: "8px" }}>
                <div style={{ fontSize: "0.75rem", color: "var(--text-tertiary)" }}>Average Quality Score</div>
                <div style={{ fontSize: "1rem", fontWeight: 600, marginTop: "4px" }}>{report.summary.averageQualityScore}%</div>
              </div>
              <div style={{ background: "var(--surface-2)", padding: "1rem", borderRadius: "8px" }}>
                <div style={{ fontSize: "0.75rem", color: "var(--text-tertiary)" }}>Average Generation Rate</div>
                <div style={{ fontSize: "1rem", fontWeight: 600, marginTop: "4px" }}>{report.summary.averageThroughput} tokens/sec</div>
              </div>
            </div>

            <h3 style={{ fontSize: "1rem", fontWeight: 600, marginBottom: "0.75rem" }}>Workload Class Breakdown</h3>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: "1rem" }}>
              {(Object.keys(report.results) as WorkloadClass[]).map((key) => {
                const res = report.results[key];
                const slo = WORKLOAD_SLOS[key];
                return (
                  <div key={key} style={{ background: "var(--surface-2)", padding: "1rem", borderRadius: "8px", border: "1px solid var(--border-default)" }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                      <span style={{ fontWeight: 650, fontSize: "0.9rem" }}>{key}</span>
                      <span
                        style={{
                          fontSize: "0.7rem",
                          fontWeight: 700,
                          padding: "2px 6px",
                          borderRadius: "4px",
                          background: res.passedSLO ? "rgba(34, 197, 94, 0.15)" : "rgba(239, 68, 68, 0.15)",
                          color: res.passedSLO ? "#4ade80" : "#f87171",
                        }}
                      >
                        {res.promotionStatus}
                      </span>
                    </div>

                    <div style={{ marginTop: "0.75rem", fontSize: "0.8rem", display: "flex", flexDirection: "column", gap: "4px" }}>
                      <div style={{ display: "flex", justifyContent: "space-between" }}>
                        <span style={{ color: "var(--text-tertiary)" }}>Latency / Cold Start:</span>
                        <span>{res.inferenceLatencyMs}ms / {res.coldStartMs}ms</span>
                      </div>
                      <div style={{ display: "flex", justifyContent: "space-between" }}>
                        <span style={{ color: "var(--text-tertiary)" }}>Memory Allocated:</span>
                        <span>{res.memoryMb} MB (SLO &le; {slo.maxMemoryMb}MB)</span>
                      </div>
                      <div style={{ display: "flex", justifyContent: "space-between" }}>
                        <span style={{ color: "var(--text-tertiary)" }}>Throughput:</span>
                        <span>{res.throughputTokensPerSec} tok/s</span>
                      </div>
                      <div style={{ display: "flex", justifyContent: "space-between" }}>
                        <span style={{ color: "var(--text-tertiary)" }}>Task Quality Parity:</span>
                        <span>{res.qualityScore}% (SLO &ge; {slo.minQualityScore}%)</span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </section>

      {/* Consortium Multi-Signature Governance Console */}
      <KillSwitchConsole />

      {/* Consortium Policy & Trustee Quorum Editor */}
      <ConsortiumPolicyEditor />
    </div>
  );
}
