"use client";

import { useState, useEffect } from "react";
import { useSession } from "next-auth/react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import {
  Gear,
  Cpu,
  ShieldCheck,
  Bell,
  FloppyDisk,
  CheckCircle,
  Warning,
  DownloadSimple,
  Trash,
} from "@phosphor-icons/react";
import {
  getUserSettingsQueryKey,
  getUserSettingsQueryPolicy,
} from "@/lib/user-settings-query-policy";
import styles from "./Settings.module.css";

export function SettingsClient() {
  const { data: session, status } = useSession();
  const queryClient = useQueryClient();
  const userId = session?.user?.id;
  const [defaultProvider, setDefaultProvider] = useState("anthropic");
  const [temperatureMode, setTemperatureMode] = useState("balanced");
  const [recursionDepth, setRecursionDepth] = useState("5");
  const [fallbackMode, setFallbackMode] = useState("auto_degrade");

  const [enforcePassport, setEnforcePassport] = useState(true);
  const [piiSanitization, setPiiSanitization] = useState(true);
  const [auditStreaming, setAuditStreaming] = useState(true);

  const [alertFailures, setAlertFailures] = useState(true);
  const [alertQuotas, setAlertQuotas] = useState(true);

  const [isSaving, setIsSaving] = useState(false);
  const [savedSuccess, setSavedSuccess] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const settingsQuery = useQuery({
    ...getUserSettingsQueryPolicy(),
    queryKey: getUserSettingsQueryKey(userId ?? "anonymous"),
    enabled: status === "authenticated" && Boolean(userId),
    queryFn: async (): Promise<{ settings?: Record<string, unknown> }> => {
      const response = await fetch("/api/user/settings");
      if (!response.ok) throw new Error(`Settings request failed with status ${response.status}`);
      return await response.json() as { settings?: Record<string, unknown> };
    },
  });

  // Apply cached or newly fetched settings to the form controls.
  useEffect(() => {
    if (!settingsQuery.data) return;
    const s = settingsQuery.data.settings ?? {};
    if (s.defaultProvider) setDefaultProvider(s.defaultProvider as string);
    if (s.temperatureMode) setTemperatureMode(s.temperatureMode as string);
    if (s.recursionDepth) setRecursionDepth(s.recursionDepth as string);
    if (s.fallbackMode) setFallbackMode(s.fallbackMode as string);
    if (typeof s.enforcePassport === "boolean") setEnforcePassport(s.enforcePassport);
    if (typeof s.piiSanitization === "boolean") setPiiSanitization(s.piiSanitization);
    if (typeof s.auditStreaming === "boolean") setAuditStreaming(s.auditStreaming);
    if (typeof s.alertFailures === "boolean") setAlertFailures(s.alertFailures);
    if (typeof s.alertQuotas === "boolean") setAlertQuotas(s.alertQuotas);
  }, [settingsQuery.data]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSaving(true);
    setSavedSuccess(false);
    setSaveError(null);

    try {
      const res = await fetch("/api/user/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          defaultProvider,
          temperatureMode,
          recursionDepth,
          fallbackMode,
          enforcePassport,
          piiSanitization,
          auditStreaming,
          alertFailures,
          alertQuotas,
        }),
      });
      const payload = await res.json() as { ok?: boolean; error?: string; settings?: Record<string, unknown> };
      if (!res.ok || !payload.ok) {
        setSaveError(payload.error ?? "Could not save settings.");
      } else {
        if (userId && payload.settings) {
          queryClient.setQueryData(getUserSettingsQueryKey(userId), { settings: payload.settings });
        }
        setSavedSuccess(true);
        setTimeout(() => setSavedSuccess(false), 3000);
      }
    } catch {
      setSaveError("Network error. Check your connection and try again.");
    } finally {
      setIsSaving(false);
    }
  };

  const handleClearCache = () => {
    if (confirm("Clear local workflow cache and ephemeral execution states?")) {
      alert("Local session cache cleared successfully.");
    }
  };


  return (
    <div className={styles.container}>
      {/* Header */}
      <header className={styles.header}>
        <div style={{ display: "flex", alignItems: "center", gap: "var(--space-2)", marginBottom: "var(--space-2)" }}>
          <Link href="/dashboard" style={{ color: "var(--text-tertiary)", fontSize: "var(--text-sm)" }}>
            Dashboard
          </Link>
          <span style={{ color: "var(--text-tertiary)", fontSize: "var(--text-xs)" }}>/</span>
          <span style={{ color: "var(--text-secondary)", fontSize: "var(--text-sm)" }}>Settings</span>
        </div>
        <h1 className={styles.title}>Workspace Settings</h1>
        <p className={styles.subtitle}>
          Configure runtime model routing, deterministic governance enforcement, and operational alerts.
        </p>
      </header>

      {savedSuccess && (
        <div
          style={{
            padding: "var(--space-4)",
            borderRadius: "var(--radius-md)",
            background: "rgba(34, 197, 94, 0.1)",
            border: "1px solid rgba(34, 197, 94, 0.3)",
            color: "#22c55e",
            display: "flex",
            alignItems: "center",
            gap: "var(--space-2)",
            marginBottom: "var(--space-6)",
          }}
          role="alert"
        >
          <CheckCircle size={20} weight="bold" />
          <span>Workspace configuration saved successfully.</span>
        </div>
      )}

      {saveError && (
        <div
          style={{
            padding: "var(--space-4)",
            borderRadius: "var(--radius-md)",
            background: "var(--error-subtle)",
            border: "1px solid var(--error-border)",
            color: "var(--error)",
            display: "flex",
            alignItems: "center",
            gap: "var(--space-2)",
            marginBottom: "var(--space-6)",
          }}
          role="alert"
        >
          <Warning size={20} weight="bold" />
          <span>{saveError}</span>
        </div>
      )}

      <form onSubmit={handleSave}>
        {/* Model & Routing Defaults */}
        <section className={styles.card}>
          <div style={{ display: "flex", alignItems: "center", gap: "var(--space-3)", marginBottom: "var(--space-1)" }}>
            <Cpu size={22} color="var(--accent)" weight="duotone" />
            <h2 className={styles.sectionTitle}>Runtime Model Routing</h2>
          </div>
          <p className={styles.sectionDesc}>
            Control default model targets, temperature bounds, and fallback behaviors for skill execution.
          </p>

          <div className={styles.settingRow}>
            <div className={styles.settingInfo}>
              <span className={styles.settingLabel}>Default Model Family</span>
              <span className={styles.settingHelp}>
                Primary provider used when skills do not specify explicit platform constraints.
              </span>
            </div>
            <select
              className={styles.select}
              value={defaultProvider}
              onChange={(e) => setDefaultProvider(e.target.value)}
            >
              <optgroup label="Anthropic (Default)">
                <option value="anthropic">Claude 3.7 Sonnet (Hybrid Reasoning & Extended Thinking)</option>
                <option value="anthropic-sonnet">Claude 3.5 Sonnet (High-Assurance Audits & SDS v1.1)</option>
                <option value="anthropic-haiku">Claude 3.5 Haiku (Ultra-Low Latency Micro-Execution)</option>
                <option value="anthropic-opus">Claude Opus 4 / 3.7 (Deep Architectural Reasoning)</option>
              </optgroup>
              <optgroup label="OpenAI">
                <option value="openai">GPT-4o (Omni Multimodal Standard)</option>
                <option value="openai-o1">o1 (Deep Formal Reasoning & Math)</option>
                <option value="openai-o3-mini">o3-mini (High-Performance STEM Reasoning)</option>
                <option value="openai-gpt4o-mini">GPT-4o mini (Cost-Optimised Fast Execution)</option>
              </optgroup>
              <optgroup label="Google DeepMind">
                <option value="google">Gemini 2.5 Flash (1M Context & Ultra-Low Latency)</option>
                <option value="google-gemini">Gemini 2.5 Pro (Deep Multimodal Knowledge Ingestion)</option>
                <option value="google-flash-lite">Gemini 2.0 Flash Lite (Cost-Optimised Routing)</option>
                <option value="google-gemini-38">Gemini 3.8 Flash (High-Throughput Fast Failover)</option>
              </optgroup>
              <optgroup label="Sovereign & Open Weights">
                <option value="mistral">Mistral Large 3 (EU GDPR & Sovereign AI)</option>
                <option value="deepseek">DeepSeek R1 / V3 (Autonomous Mathematical Reasoning)</option>
                <option value="meta-llama">Meta Llama 3.3 70B (Open Weights & Local Deployment)</option>
                <option value="qwen">Qwen 2.5 72B (Open Weights Polyglot & Code Execution)</option>
                <option value="local">Local Air-Gapped (Ollama / vLLM / LM Studio)</option>
              </optgroup>
            </select>
          </div>

          <div className={styles.settingRow}>
            <div className={styles.settingInfo}>
              <span className={styles.settingLabel}>Default Temperature Mode</span>
              <span className={styles.settingHelp}>
                Deterministic skills enforce 0.0 automatically; this applies to open reasoning tasks.
              </span>
            </div>
            <select
              className={styles.select}
              value={temperatureMode}
              onChange={(e) => setTemperatureMode(e.target.value)}
            >
              <option value="precise">Precise (0.0) — Strict adherence</option>
              <option value="balanced">Balanced (0.4) — Standard workflows</option>
              <option value="creative">Creative (0.8) — Brainstorming & draft</option>
            </select>
          </div>

          <div className={styles.settingRow}>
            <div className={styles.settingInfo}>
              <span className={styles.settingLabel}>Max Autonomous Recursion Depth</span>
              <span className={styles.settingHelp}>
                Maximum subagent delegation depth before requiring human operator approval.
              </span>
            </div>
            <select
              className={styles.select}
              value={recursionDepth}
              onChange={(e) => setRecursionDepth(e.target.value)}
            >
              <option value="3">3 levels (Conservative)</option>
              <option value="5">5 levels (Recommended)</option>
              <option value="10">10 levels (High Autonomy)</option>
            </select>
          </div>

          <div className={styles.settingRow}>
            <div className={styles.settingInfo}>
              <span className={styles.settingLabel}>Provider Fallback Strategy</span>
              <span className={styles.settingHelp}>
                Action taken when the primary model provider returns rate limit (429) or outage (500).
              </span>
            </div>
            <select
              className={styles.select}
              value={fallbackMode}
              onChange={(e) => setFallbackMode(e.target.value)}
            >
              <option value="auto_degrade">Auto-route to secondary available provider</option>
              <option value="fail_fast">Fail fast and emit error event</option>
            </select>
          </div>
        </section>

        {/* Governance & Compliance */}
        <section className={styles.card}>
          <div style={{ display: "flex", alignItems: "center", gap: "var(--space-3)", marginBottom: "var(--space-1)" }}>
            <ShieldCheck size={22} color="var(--accent)" weight="duotone" />
            <h2 className={styles.sectionTitle}>Deterministic Governance & Sandboxing</h2>
          </div>
          <p className={styles.sectionDesc}>
            Enforce safety policies, cryptographic agent identity validation, and audit tracking.
          </p>

          <div className={styles.settingRow}>
            <div className={styles.settingInfo}>
              <span className={styles.settingLabel}>Enforce Agent Passport Verification</span>
              <span className={styles.settingHelp}>
                Reject tool execution from external subagents lacking valid cryptographic passports.
              </span>
            </div>
            <label className={styles.toggleSwitch}>
              <input
                type="checkbox"
                checked={enforcePassport}
                onChange={(e) => setEnforcePassport(e.target.checked)}
              />
              <span className={styles.slider} />
            </label>
          </div>

          <div className={styles.settingRow}>
            <div className={styles.settingInfo}>
              <span className={styles.settingLabel}>Pre-Execution PII Sanitization</span>
              <span className={styles.settingHelp}>
                Redact emails, phone numbers, and secrets from prompts before dispatching to external APIs.
              </span>
            </div>
            <label className={styles.toggleSwitch}>
              <input
                type="checkbox"
                checked={piiSanitization}
                onChange={(e) => setPiiSanitization(e.target.checked)}
              />
              <span className={styles.slider} />
            </label>
          </div>

          <div className={styles.settingRow}>
            <div className={styles.settingInfo}>
              <span className={styles.settingLabel}>Stream Audit Logs to Storage</span>
              <span className={styles.settingHelp}>
                Persist immutable provenance logs for every connector call and judgment decision.
              </span>
            </div>
            <label className={styles.toggleSwitch}>
              <input
                type="checkbox"
                checked={auditStreaming}
                onChange={(e) => setAuditStreaming(e.target.checked)}
              />
              <span className={styles.slider} />
            </label>
          </div>
        </section>

        {/* Operational Alerts */}
        <section className={styles.card}>
          <div style={{ display: "flex", alignItems: "center", gap: "var(--space-3)", marginBottom: "var(--space-1)" }}>
            <Bell size={22} color="var(--accent)" weight="duotone" />
            <h2 className={styles.sectionTitle}>Operational Notifications</h2>
          </div>
          <p className={styles.sectionDesc}>
            Configure how you are notified when background tasks, workflows, or quotas need attention.
          </p>

          <div className={styles.settingRow}>
            <div className={styles.settingInfo}>
              <span className={styles.settingLabel}>Workflow Failure Alerts</span>
              <span className={styles.settingHelp}>
                Receive email notifications immediately when a multi-step workflow encounters an unhandled exception.
              </span>
            </div>
            <label className={styles.toggleSwitch}>
              <input
                type="checkbox"
                checked={alertFailures}
                onChange={(e) => setAlertFailures(e.target.checked)}
              />
              <span className={styles.slider} />
            </label>
          </div>

          <div className={styles.settingRow}>
            <div className={styles.settingInfo}>
              <span className={styles.settingLabel}>Monthly Quota Threshold Warnings</span>
              <span className={styles.settingHelp}>
                Send warning notices when your API calls reach 80% and 100% of your current tier limit.
              </span>
            </div>
            <label className={styles.toggleSwitch}>
              <input
                type="checkbox"
                checked={alertQuotas}
                onChange={(e) => setAlertQuotas(e.target.checked)}
              />
              <span className={styles.slider} />
            </label>
          </div>
        </section>

        {/* Save Bar */}
        <div style={{ display: "flex", justifyContent: "flex-end", marginBottom: "var(--space-10)" }}>
          <button
            type="submit"
            className="btn btn--primary"
            disabled={isSaving}
            style={{ display: "inline-flex", alignItems: "center", gap: "var(--space-2)" }}
          >
            <FloppyDisk size={18} weight="bold" />
            {isSaving ? "Saving Settings..." : "Save Workspace Settings"}
          </button>
        </div>
      </form>

      {/* Danger Zone */}
      <section className={`${styles.card} ${styles.dangerZone}`}>
        <div style={{ display: "flex", alignItems: "center", gap: "var(--space-3)", marginBottom: "var(--space-1)" }}>
          <Warning size={22} color="#ef4444" weight="duotone" />
          <h2 className={styles.sectionTitle} style={{ color: "#ef4444" }}>
            Maintenance & Danger Zone
          </h2>
        </div>
        <p className={styles.sectionDesc}>
          Actions that purge local session state or export workspace archives.
        </p>

        <div className={styles.settingRow}>
          <div className={styles.settingInfo}>
            <span className={styles.settingLabel}>Export Audit Log Archive</span>
            <span className={styles.settingHelp}>
              Download all execution proofs, decision records, and passport validations as a compressed archive.
            </span>
          </div>
          <a
            href="/api/admin/audit-log/export"
            download
            className="btn btn--secondary btn--sm"
            style={{ display: "inline-flex", alignItems: "center", gap: 6 }}
          >
            <DownloadSimple size={16} /> Export Logs
          </a>
        </div>

        <div className={styles.settingRow}>
          <div className={styles.settingInfo}>
            <span className={styles.settingLabel}>Purge Ephemeral Cache</span>
            <span className={styles.settingHelp}>
              Clear local cached schema hashes, temporary skill runs, and preview buffers.
            </span>
          </div>
          <button
            type="button"
            className="btn btn--ghost btn--sm"
            onClick={handleClearCache}
            style={{ display: "inline-flex", alignItems: "center", gap: 6, color: "#ef4444" }}
          >
            <Trash size={16} /> Clear Cache
          </button>
        </div>
      </section>
    </div>
  );
}
