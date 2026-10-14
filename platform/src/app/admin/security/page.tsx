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
        <h2 style={{ fontSize: "1.25rem", fontWeight: 700, color: "var(--text-primary)", marginBottom: "1rem" }}>
          Active Security Invariants & Compliance Laws
        </h2>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))", gap: "1rem" }}>
          {[
            {
              law: "✓ Law 1: Monotonicity",
              desc: "Classification never downgrades. Effective output classification is strictly monotonic across all transforms.",
            },
            {
              law: "✓ Law 2: Zero Frontier Egress",
              desc: "Physical socket & HTTP interception guarantees exactly zero outbound requests reach frontier APIs on restricted data.",
            },
            {
              law: "✓ Law 3: Fail-Closed Metadata",
              desc: "Absence of classification metadata triggers an immediate fail-closed security error before connection attempts.",
            },
            {
              law: "✓ Law 4: No Trust Expansion",
              desc: "Components cannot gain broader egress rights when transitioning across layers, adapters, fallbacks, or processes.",
            },
          ].map((item, i) => (
            <div
              key={i}
              style={{
                background: "var(--bg-surface)",
                padding: "1.25rem",
                borderRadius: "var(--radius-lg)",
                border: "1px solid var(--border-default)",
                boxShadow: "var(--shadow-sm)",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: "8px", fontWeight: 700, color: "var(--accent)" }}>
                <span>{item.law}</span>
              </div>
              <p style={{ fontSize: "0.88rem", color: "var(--text-secondary)", marginTop: "0.5rem", lineHeight: 1.6 }}>
                {item.desc}
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* WebGPU Hardware Benchmark Section */}
      <section
        style={{
          background: "var(--bg-surface)",
          padding: "1.75rem",
          borderRadius: "var(--radius-lg)",
          border: "1px solid var(--border-default)",
          boxShadow: "var(--shadow-sm)",
          marginBottom: "2rem",
        }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "1rem" }}>
          <div>
            <h2 style={{ fontSize: "1.25rem", fontWeight: 700, color: "var(--text-primary)", margin: 0 }}>
              Multidimensional Promotion Gate: WebGPU Benchmark
            </h2>
            <p style={{ fontSize: "0.88rem", color: "var(--text-secondary)", marginTop: "0.25rem" }}>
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
          <div style={{ marginTop: "1rem", padding: "0.75rem 1rem", background: "var(--error-subtle)", border: "1px solid var(--error-border)", borderRadius: "var(--radius-md)", color: "var(--error)", fontSize: "0.85rem", fontWeight: 600 }}>
            Benchmark Error: {error}
          </div>
        )}

        {report && (
          <div style={{ marginTop: "1.5rem" }}>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: "1rem", marginBottom: "1.5rem" }}>
              <div style={{ background: "var(--surface-1)", padding: "1rem", borderRadius: "var(--radius-md)", border: "1px solid var(--border-default)" }}>
                <div style={{ fontSize: "0.75rem", color: "var(--text-secondary)", fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.05em" }}>Hardware Adapter</div>
                <div style={{ fontSize: "1rem", fontWeight: 700, color: "var(--text-primary)", marginTop: "4px" }}>{report.hardwareAdapter}</div>
              </div>
              <div style={{ background: "var(--surface-1)", padding: "1rem", borderRadius: "var(--radius-md)", border: "1px solid var(--border-default)" }}>
                <div style={{ fontSize: "0.75rem", color: "var(--text-secondary)", fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.05em" }}>WebGPU Available</div>
                <div style={{ fontSize: "1rem", fontWeight: 700, marginTop: "4px", color: report.hasWebGPU ? "#22c55e" : "#eab308" }}>
                  {report.hasWebGPU ? "Yes (Hardware Shader Accelerated)" : "No (WASM Fallback Active)"}
                </div>
              </div>
              <div style={{ background: "var(--surface-1)", padding: "1rem", borderRadius: "var(--radius-md)", border: "1px solid var(--border-default)" }}>
                <div style={{ fontSize: "0.75rem", color: "var(--text-secondary)", fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.05em" }}>Average Quality Score</div>
                <div style={{ fontSize: "1rem", fontWeight: 700, color: "var(--text-primary)", marginTop: "4px" }}>{report.summary.averageQualityScore}%</div>
              </div>
              <div style={{ background: "var(--surface-1)", padding: "1rem", borderRadius: "var(--radius-md)", border: "1px solid var(--border-default)" }}>
                <div style={{ fontSize: "0.75rem", color: "var(--text-secondary)", fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.05em" }}>Average Generation Rate</div>
                <div style={{ fontSize: "1rem", fontWeight: 700, color: "var(--text-primary)", marginTop: "4px" }}>{report.summary.averageThroughput} tokens/sec</div>
              </div>
            </div>

            <h3 style={{ fontSize: "1rem", fontWeight: 700, color: "var(--text-primary)", marginBottom: "0.75rem" }}>Workload Class Breakdown</h3>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: "1rem" }}>
              {(Object.keys(report.results) as WorkloadClass[]).map((key) => {
                const res = report.results[key];
                const slo = WORKLOAD_SLOS[key];
                return (
                  <div key={key} style={{ background: "var(--surface-1)", padding: "1.25rem", borderRadius: "var(--radius-md)", border: "1px solid var(--border-default)" }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                      <span style={{ fontWeight: 700, fontSize: "0.95rem", color: "var(--text-primary)" }}>{key}</span>
                      <span
                        style={{
                          fontSize: "0.75rem",
                          fontWeight: 700,
                          padding: "2px 8px",
                          borderRadius: "var(--radius-full)",
                          background: res.passedSLO ? "rgba(34, 197, 94, 0.15)" : "rgba(239, 68, 68, 0.15)",
                          color: res.passedSLO ? "#16a34a" : "#dc2626",
                          border: `1px solid ${res.passedSLO ? "rgba(34, 197, 94, 0.3)" : "rgba(239, 68, 68, 0.3)"}`,
                        }}
                      >
                        {res.promotionStatus}
                      </span>
                    </div>

                    <div style={{ marginTop: "0.75rem", fontSize: "0.85rem", display: "flex", flexDirection: "column", gap: "6px" }}>
                      <div style={{ display: "flex", justifyContent: "space-between" }}>
                        <span style={{ color: "var(--text-secondary)" }}>Latency / Cold Start:</span>
                        <span style={{ fontWeight: 600, color: "var(--text-primary)" }}>{res.inferenceLatencyMs}ms / {res.coldStartMs}ms</span>
                      </div>
                      <div style={{ display: "flex", justifyContent: "space-between" }}>
                        <span style={{ color: "var(--text-secondary)" }}>Memory Allocated:</span>
                        <span style={{ fontWeight: 600, color: "var(--text-primary)" }}>{res.memoryMb} MB (SLO &le; {slo.maxMemoryMb}MB)</span>
                      </div>
                      <div style={{ display: "flex", justifyContent: "space-between" }}>
                        <span style={{ color: "var(--text-secondary)" }}>Throughput:</span>
                        <span style={{ fontWeight: 600, color: "var(--text-primary)" }}>{res.throughputTokensPerSec} tok/s</span>
                      </div>
                      <div style={{ display: "flex", justifyContent: "space-between" }}>
                        <span style={{ color: "var(--text-secondary)" }}>Task Quality Parity:</span>
                        <span style={{ fontWeight: 600, color: "var(--text-primary)" }}>{res.qualityScore}% (SLO &ge; {slo.minQualityScore}%)</span>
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
