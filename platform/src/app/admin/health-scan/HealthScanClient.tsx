"use client";

import { useState, useCallback } from "react";
import {
  HeartbeatIcon as Heartbeat,
  CheckCircle,
  WarningCircle,
  XCircle,
  ArrowClockwise,
  Database,
  ShieldCheck,
  Plugs,
  Robot,
  CloudArrowUp,
  Cpu,
  SquaresFour,
  Clock,
  ArrowSquareOut,
} from "@phosphor-icons/react";
import Link from "next/link";
import { ADMIN_NAV } from "../nav";
import adminStyles from "../Admin.module.css";
import styles from "./HealthScan.module.css";

interface Check {
  name: string;
  status: "ok" | "warn" | "error";
  detail: string;
  ms?: number;
}

interface LayerResult {
  id: string;
  name: string;
  status: "ok" | "warn" | "error";
  checks: Check[];
  ms: number;
  error?: string;
}

interface ScanReport {
  status: "healthy" | "degraded" | "critical";
  score: number;
  layers: LayerResult[];
  ts: string;
  durationMs: number;
}

const LAYER_ICONS: Record<string, React.ElementType> = {
  L1: Database,
  L2: SquaresFour,
  L3: ShieldCheck,
  L4: Plugs,
  L5: Robot,
  L6: CloudArrowUp,
  L7: Cpu,
};

const STATUS_COLORS = {
  ok: "#10b981",
  warn: "#f59e0b",
  error: "#ef4444",
};

const OVERALL_COLORS = {
  healthy: "#10b981",
  degraded: "#f59e0b",
  critical: "#ef4444",
};

function StatusIcon({ status, size = 16 }: { status: "ok" | "warn" | "error"; size?: number }) {
  if (status === "ok") return <CheckCircle size={size} weight="fill" color={STATUS_COLORS.ok} />;
  if (status === "warn") return <WarningCircle size={size} weight="fill" color={STATUS_COLORS.warn} />;
  return <XCircle size={size} weight="fill" color={STATUS_COLORS.error} />;
}

function ScoreRing({ score, status }: { score: number; status: ScanReport["status"] }) {
  const radius = 54;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (score / 100) * circumference;
  const color = OVERALL_COLORS[status];

  return (
    <div className={styles.scoreRing}>
      <svg width={128} height={128} viewBox="0 0 128 128">
        <circle cx={64} cy={64} r={radius} fill="none" stroke="rgba(255,255,255,0.05)" strokeWidth={10} />
        <circle
          cx={64} cy={64} r={radius} fill="none"
          stroke={color} strokeWidth={10}
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          strokeLinecap="round"
          transform="rotate(-90 64 64)"
          style={{ transition: "stroke-dashoffset 1s ease" }}
        />
      </svg>
      <div className={styles.scoreValue}>
        <span style={{ color }}>{score}</span>
        <small>/100</small>
      </div>
    </div>
  );
}

export default function FullBodyScanClient() {
  const [report, setReport] = useState<ScanReport | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const runScan = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/admin/health-scan", { cache: "no-store" });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json() as ScanReport;
      setReport(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Scan failed");
    } finally {
      setLoading(false);
    }
  }, []);

  return (
    <div className={adminStyles.adminLayout}>
      {/* ── Sidebar ──────────────────────────────────────────────────────── */}
      <aside className={adminStyles.adminSidebar}>
        <div className={adminStyles.sidebarHeader}>Admin Console</div>
        <nav className={adminStyles.navMenu} aria-label="Admin navigation">
          {ADMIN_NAV.map(({ href, label, icon: Icon }) => (
            <Link
              key={href}
              href={href}
              className={adminStyles.navLink}
              aria-label={label}
            >
              <Icon size={16} weight="duotone" aria-hidden="true" />
              {label}
            </Link>
          ))}
          <Link
            href="/admin/health-scan"
            className={`${adminStyles.navLink} ${adminStyles.navLinkActive}`}
            aria-label="Full Body Scan"
            aria-current="page"
          >
            <Heartbeat size={16} weight="duotone" aria-hidden="true" />
            Full Body Scan
          </Link>
        </nav>
      </aside>

      {/* ── Main Content ─────────────────────────────────────────────────── */}
      <div className={adminStyles.adminMain}>
        {/* Header */}
        <div className={styles.header}>
          <div>
            <h1 className={styles.title}>
              <Heartbeat size={24} weight="duotone" style={{ color: "#e8601f" }} />
              Full Body Scan
            </h1>
            <p className={styles.subtitle}>
              7-layer automated platform health diagnostic — DB, registry, auth, integrations, MCP runtime, ingestion pipeline, and edge compatibility.
            </p>
          </div>
          <button
            onClick={runScan}
            disabled={loading}
            className={styles.runButton}
            aria-label="Run full body scan"
          >
            <ArrowClockwise size={16} weight="bold" className={loading ? styles.spinning : ""} />
            {loading ? "Scanning…" : report ? "Re-scan" : "Run Scan"}
          </button>
        </div>

        {/* Error state */}
        {error && (
          <div className={styles.errorBanner} role="alert">
            <XCircle size={16} weight="fill" />
            Scan failed: {error}
          </div>
        )}

        {/* Empty state */}
        {!report && !loading && !error && (
          <div className={styles.emptyState}>
            <Heartbeat size={48} weight="duotone" style={{ color: "#e8601f", opacity: 0.5 }} />
            <h2>No scan data yet</h2>
            <p>Click <strong>Run Scan</strong> to run a real-time diagnostic across all 7 platform layers.</p>
            <p style={{ fontSize: "var(--text-xs)", color: "var(--text-muted)", marginTop: "var(--space-2)" }}>
              Scan typically completes in 3–8 seconds
            </p>
          </div>
        )}

        {/* Loading shimmer */}
        {loading && (
          <div className={styles.layerGrid}>
            {["L1", "L2", "L3", "L4", "L5", "L6", "L7"].map((id) => (
              <div key={id} className={`${styles.layerCard} ${styles.shimmer}`}>
                <div className={styles.shimmerLine} style={{ width: "60%", height: 16 }} />
                <div className={styles.shimmerLine} style={{ width: "40%", height: 12, marginTop: 8 }} />
              </div>
            ))}
          </div>
        )}

        {/* Results */}
        {report && !loading && (
          <>
            {/* Overall score */}
            <div className={styles.overallCard}>
              <ScoreRing score={report.score} status={report.status} />
              <div className={styles.overallInfo}>
                <div
                  className={styles.overallBadge}
                  style={{ background: `${OVERALL_COLORS[report.status]}18`, color: OVERALL_COLORS[report.status], borderColor: `${OVERALL_COLORS[report.status]}30` }}
                >
                  {report.status.toUpperCase()}
                </div>
                <h2 style={{ margin: 0, fontSize: "var(--text-xl)", fontWeight: 700 }}>
                  Platform is {report.status === "healthy" ? "fully operational" : report.status === "degraded" ? "running with warnings" : "experiencing issues"}
                </h2>
                <div className={styles.overallMeta}>
                  <span><Clock size={13} /> Scanned {new Date(report.ts).toLocaleTimeString()}</span>
                  <span>Completed in {report.durationMs}ms</span>
                  <span>{report.layers.filter(l => l.status === "ok").length}/7 layers healthy</span>
                </div>
              </div>
            </div>

            {/* Layer grid */}
            <div className={styles.layerGrid}>
              {report.layers.map((layer) => {
                const Icon = LAYER_ICONS[layer.id] ?? SquaresFour;
                const color = STATUS_COLORS[layer.status];
                return (
                  <div key={layer.id} className={styles.layerCard} style={{ borderColor: `${color}25` }}>
                    <div className={styles.layerHeader}>
                      <div className={styles.layerTitle}>
                        <Icon size={18} weight="duotone" style={{ color }} />
                        <span>{layer.id}</span>
                        <strong>{layer.name}</strong>
                      </div>
                      <div className={styles.layerMeta}>
                        <StatusIcon status={layer.status} size={18} />
                        <span style={{ fontSize: "var(--text-xs)", color: "var(--text-muted)" }}>{layer.ms}ms</span>
                      </div>
                    </div>

                    <div className={styles.checkList}>
                      {layer.checks.map((check, i) => (
                        <div key={i} className={styles.checkRow}>
                          <StatusIcon status={check.status} size={13} />
                          <div className={styles.checkContent}>
                            <span className={styles.checkName}>{check.name}</span>
                            <span
                              className={styles.checkDetail}
                              style={{ color: check.status === "error" ? STATUS_COLORS.error : check.status === "warn" ? STATUS_COLORS.warn : "var(--text-muted)" }}
                            >
                              {check.detail}
                            </span>
                          </div>
                          {check.ms !== undefined && (
                            <span className={styles.checkMs}>{check.ms}ms</span>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Action links */}
            <div className={styles.actions}>
              {report.layers.some(l => l.status !== "ok") && (
                <p className={styles.actionsHint}>
                  Warnings or errors found. Check Vercel environment variables for missing keys, and ensure the database migration is current.
                </p>
              )}
              <div className={styles.actionLinks}>
                <Link href="/api/admin/health-scan" target="_blank" className={styles.actionLink}>
                  <ArrowSquareOut size={14} /> Raw JSON
                </Link>
                <Link href="/admin" className={styles.actionLink}>
                  ← Admin Overview
                </Link>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
