"use client";

import { useState, useTransition, useMemo } from "react";
import Link from "next/link";
import {
  FileCode,
  CheckCircle,
  FloppyDisk,
  Copy,
  DownloadSimple,
  Sparkle,
  ArrowClockwise,
  ShieldCheck,
  DeviceMobile,
  WarningCircle,
  Eye,
  Code,
  ArrowSquareOut,
} from "@phosphor-icons/react";
import styles from "./Rules.module.css";

export interface InitialRulesData {
  id: string | null;
  title: string;
  content: string;
  timestamp: string | null;
  isDefault: boolean;
}

const TEMPLATES: Record<string, { name: string; icon: typeof Sparkle; description: string; content: string }> = {
  default: {
    name: "Full-Stack TypeScript & Next.js",
    icon: Code,
    description: "Production App Router, Prisma ORM, strict Zod schemas, and clean error handling.",
    content: `# SkillOS Labs Inc Global Workspace Rules
# File: SkillOS Labs Inc.rules.yaml (or .SkillOS Labs Incrules)
# Saving these rules enables automatic injection into subsequent skill activations.

version: "1.0"
workspace:
  name: "SkillOS Labs Inc Project"
  environment: "production"

engineering_standards:
  language: "typescript"
  framework: "nextjs-app-router"
  database: "postgresql-with-prisma"
  principles:
    - "Server components by default; reserve 'use client' only for interactive leaves."
    - "Zero unvalidated input: all network and user inputs must pass strict Zod schemas."
    - "No raw SQL: all relational data queries must use Prisma ORM bindings."
    - "Every external service failure must be handled explicitly with structured errors."

security_and_privacy:
  pii_policy: "strict_redaction"
  prohibited:
    - "Never log tokens, passwords, credentials, or customer PII in console or traces."
    - "Never commit raw secrets, .env files, or private keys to source control."
  cryptography:
    algorithm: "AES-256-GCM"
    key_derivation: "PBKDF2-SHA256"

agent_behavior:
  autonomy_level: "semi_autonomous"
  quality_gates:
    pre_execution: "verify_dependencies_and_syntax"
    pre_presentation: "run_pre_mortem_and_3am_test"
`,
  },
  security: {
    name: "Strict Security & Privacy First",
    icon: ShieldCheck,
    description: "Zero-PII logging, AES-256-GCM encryption, HMAC verification, and strict compliance.",
    content: `# SkillOS Labs Inc Strict Security & Privacy Constraints
version: "1.0"
security_profile: "high_assurance"

compliance:
  frameworks: ["soc2", "hipaa", "gdpr"]
  data_residency: "isolated"

rules:
  - "Zero unmasked PII in application logs, audit logs, or error traces."
  - "All sensitive data at rest must be encrypted using AES-256-GCM."
  - "All egress HTTP calls must enforce HTTPS with strict TLS 1.3 verification."
  - "Inputs must be validated against shape, type, range, encoding, and semantic meaning."
  - "Treat all external webhooks as hostile; verify cryptographic HMAC signatures before parsing."
  - "Human approval required for any IAM, role elevation, or database mutation operations."
`,
  },
  mobilePayments: {
    name: "Mobile & Emerging Market Payments",
    icon: DeviceMobile,
    description: "Idempotency, timeout resilience, offline queuing, and low-bandwidth design — for any mobile payment rail globally.",
    content: `# SkillOS Labs Inc Mobile & Emerging Market Payments Rules
version: "1.0"
scope: "global"  # Applies to M-Pesa, UPI, PIX, GCash, GoPay, Paystack, Flutterwave, Stripe, and equivalent rails

telecom_and_payments:
  idempotency:
    requirement: "mandatory"
    key_field: "provider_transaction_id"  # e.g. checkoutRequestID (M-Pesa), txnId (UPI), endToEndId (PIX)
    duplicate_handling: "return_cached_receipt_without_retriggering_credits"
  network_resilience:
    timeout_ms: 30000
    retry_strategy: "exponential_backoff_with_jitter"
    offline_behavior: "queue_locally_and_sync_on_reconnect"
  webhook_trust:
    validate: "cryptographic_hmac_or_provider_signature"
    treat_as: "hostile_until_verified"

mobile_first_design:
  target_bandwidth: "3G_and_edge_networks"  # Default for emerging markets globally
  bundle_budget_kb: 150
  font_display: "swap"
  ussd_sms_limits:
    max_sms_chars: 160
    max_ussd_screen_chars: 182
`,
  },
  operator: {
    name: "3AM Operator & Reliability",
    icon: WarningCircle,
    description: "Explicit error codes, rollback runbooks, 2-minute diagnostic time, and dead-letter queues.",
    content: `# SkillOS Labs Inc 3AM Operator & Production Architecture Standards
version: "1.0"
tier: "mission_critical"

operator_rules:
  - "Every error response must include an explicit machine-readable code (e.g. STORAGE_UNAVAILABLE)."
  - "Rollback procedures must be documented and simpler than deployment procedures."
  - "System health must be diagnosable on a dashboard in under 2 minutes during 3am paging."
  - "All background workers and webhooks must implement dead-letter queues and retry caps."
  - "Fail open for non-critical telemetry; fail closed for authentication and financial operations."
`,
  },
};

export function RulesEditor({ initialRules }: { initialRules: InitialRulesData }) {
  const [content, setContent] = useState(initialRules.content);
  const [savedContent, setSavedContent] = useState(initialRules.content);
  const [lastSavedTime, setLastSavedTime] = useState<string | null>(initialRules.timestamp);
  const [selectedTemplate, setSelectedTemplate] = useState<string>("default");
  const [notification, setNotification] = useState<{ type: "success" | "error"; message: string } | null>(null);
  const [isPending, startTransition] = useTransition();

  const isDirty = content !== savedContent;

  const stats = useMemo(() => {
    const chars = content.length;
    const lines = content.split("\n").length;
    // Standard rule of thumb: ~4 characters per token
    const estimatedTokens = Math.ceil(chars / 4);
    return { chars, lines, estimatedTokens };
  }, [content]);

  const simulatedInjection = useMemo(() => {
    return [
      `---`,
      ``,
      `## 14. Project Rules & Constraints`,
      `You must strictly adhere to the following project-specific rules, structures, and guidelines in addition to the standard SDS definition:`,
      ``,
      `\`\`\`yaml`,
      content,
      `\`\`\``,
    ].join("\n");
  }, [content]);

  function handleApplyTemplate(key: string) {
    const template = TEMPLATES[key];
    if (!template) return;
    if (isDirty && !window.confirm("You have unsaved changes. Overwrite with this template?")) {
      return;
    }
    setContent(template.content);
    setSelectedTemplate(key);
    setNotification({
      type: "success",
      message: `Loaded template: "${template.name}". Remember to save your rules.`,
    });
  }

  async function handleSave() {
    setNotification(null);
    startTransition(async () => {
      try {
        const res = await fetch("/api/rules", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            title: "SkillOS Labs Inc.rules.yaml",
            content,
          }),
        });

        const data = await res.json();
        if (!res.ok) {
          setNotification({
            type: "error",
            message: data.error || "Failed to save project rules.",
          });
          return;
        }

        setSavedContent(content);
        setLastSavedTime(data.rules.timestamp);
        setNotification({
          type: "success",
          message: "Project rules saved successfully to SkillOS Labs Inc platform memory.",
        });
      } catch (err) {
        setNotification({
          type: "error",
          message: err instanceof Error ? err.message : "Network error while saving.",
        });
      }
    });
  }

  async function handleCopy(textToCopy: string, label: string) {
    try {
      await navigator.clipboard.writeText(textToCopy);
      setNotification({ type: "success", message: `Copied ${label} to clipboard.` });
    } catch {
      setNotification({ type: "error", message: "Clipboard access was denied. Select and copy the text manually." });
    }
  }

  function handleDownload(filename: string) {
    const blob = new Blob([content], { type: "text/yaml;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    setNotification({
      type: "success",
      message: `Downloaded ${filename} for your project workspace.`,
    });
  }

  return (
    <div className={styles.page}>
      {/* Header */}
      <div className={styles.header}>
        <div className={styles.headerLeft}>
          <div className={styles.iconWrap}>
            <FileCode size={32} weight="duotone" />
          </div>
          <div>
            <div className={styles.titleRow}>
              <h1>Project Rules</h1>
              <span className={styles.badge}>
                {isDirty ? "Unsaved Changes" : "Synchronized"}
              </span>
            </div>
            <p className={styles.subtitle}>
              Global constraints and operational guidelines. Saved account rules are fetched on each authenticated runtime activation. The preview shows the prompt section shape; it does not run a model.
            </p>
          </div>
        </div>
        <Link href="/dashboard" className="btn btn--secondary">
          ← Dashboard
        </Link>
      </div>

      {/* Runtime Injection Explainer Banner */}
      <div className={styles.runtimeBanner}>
        <div className={styles.runtimeBannerText}>
          <strong>Runtime behavior:</strong> With a platform API key, the runtime fetches saved account rules. It also searches the current project and parent directories for{" "}
          <code>SkillOS Labs Inc.rules.yaml</code> or <code>.SkillOS Labs Incrules</code> and appends that local file. If saved account rules cannot be loaded, activation fails before quota is consumed.
        </div>
      </div>

      {/* Notifications */}
      {notification && (
        <div
          className={`${styles.notification} ${notification.type === "success" ? styles.notificationSuccess : styles.notificationError
            }`}
        >
          {notification.type === "success" ? (
            <CheckCircle size={20} weight="fill" />
          ) : (
            <WarningCircle size={20} weight="fill" />
          )}
          <span>{notification.message}</span>
        </div>
      )}

      {/* Starter Templates */}
      <div className={styles.templateBar}>
        <div className={styles.templateLabel}>
          <Sparkle size={16} weight="duotone" />
          <span>Quick-Start Standard Templates</span>
        </div>
        <div className={styles.templateChips}>
          {Object.entries(TEMPLATES).map(([key, item]) => {
            const Icon = item.icon;
            const isActive = selectedTemplate === key;
            return (
              <button
                key={key}
                type="button"
                className={`${styles.templateChip} ${isActive ? styles.templateChipActive : ""}`}
                onClick={() => handleApplyTemplate(key)}
                title={item.description}
              >
                <Icon size={16} weight={isActive ? "fill" : "duotone"} />
                <span>{item.name}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Split Workspace: Editor & Runtime Injection Preview */}
      <div className={styles.workspaceLayout}>
        {/* Editor Panel */}
        <div className={styles.panel}>
          <div className={styles.panelHeader}>
            <div className={styles.panelTitle}>
              <Code size={16} weight="bold" />
              <span>SkillOS Labs Inc.rules.yaml (Editor)</span>
            </div>
            <div className={styles.panelActions}>
              <button
                type="button"
                className="btn btn--ghost btn--sm"
                onClick={() => handleCopy(content, "rules YAML")}
                title="Copy YAML content"
              >
                <Copy size={16} />
                <span>Copy</span>
              </button>
            </div>
          </div>
          <div className={styles.editorArea}>
            <textarea
              className={styles.textarea}
              value={content}
              onChange={(e) => setContent(e.target.value)}
              placeholder="Paste or write YAML rules here..."
              spellCheck={false}
              aria-label="YAML Rules Content"
            />
          </div>
          <div className={styles.statusBar}>
            <div className={styles.statusStats}>
              <span>{stats.lines} lines</span>
              <span>{stats.chars} chars</span>
              <span>~{stats.estimatedTokens} tokens</span>
            </div>
            <div>
              {lastSavedTime ? (
                <span>
                  Saved: {new Date(lastSavedTime).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                </span>
              ) : (
                <span>Unsaved in Cloud</span>
              )}
            </div>
          </div>
        </div>

        {/* Runtime Preview Panel */}
        <div className={styles.panel}>
          <div className={styles.panelHeader}>
            <div className={styles.panelTitle}>
              <Eye size={16} weight="bold" />
              <span>Local Rules Section Preview</span>
            </div>
            <div className={styles.panelActions}>
              <button
                type="button"
                className="btn btn--ghost btn--sm"
                onClick={() => handleCopy(simulatedInjection, "runtime prompt preview")}
                title="Copy prompt preview"
              >
                <Copy size={16} />
                <span>Copy Preview</span>
              </button>
            </div>
          </div>
          <div className={styles.previewBody}>
            <div className={styles.previewSectionHeader}>## 14. Project Rules & Constraints (Preview Only)</div>
            <div style={{ marginBottom: "var(--space-3)", color: "var(--text-secondary)" }}>
              You must strictly adhere to the following project-specific rules, structures, and guidelines in addition to the standard SDS definition:
            </div>
            <div className={styles.previewYamlBlock}>
              {content.trim() ? content : "# (No rules defined — section will be omitted by runtime)"}
            </div>
          </div>
          <div className={styles.statusBar}>
            <div className={styles.statusStats}>
              <span>Target shape: local activation prompt section</span>
            </div>
            <div>
              <span>Applied when saved to the account or present in the local project</span>
            </div>
          </div>
        </div>
      </div>

      {/* Action Bar */}
      <div className={styles.actionBar}>
        <div className={styles.actionButtonGroup}>
          <button
            type="button"
            className="btn btn--primary"
            onClick={handleSave}
            disabled={isPending || !isDirty}
          >
            {isPending ? (
              <>
                <ArrowClockwise size={18} className="spin" />
                <span>Saving to Cloud...</span>
              </>
            ) : (
              <>
                <FloppyDisk size={18} weight="bold" />
                <span>Save to Cloud</span>
              </>
            )}
          </button>

          <button
            type="button"
            className="btn btn--secondary"
            onClick={() => handleDownload("SkillOS Labs Inc.rules.yaml")}
          >
            <DownloadSimple size={18} weight="bold" />
            <span>Download SkillOS Labs Inc.rules.yaml</span>
          </button>

          <button
            type="button"
            className="btn btn--ghost"
            onClick={() => handleDownload(".SkillOS Labs Incrules")}
          >
            <DownloadSimple size={18} />
            <span>Download .SkillOS Labs Incrules</span>
          </button>
        </div>

        <div className={styles.actionButtonGroup}>
          <button
            type="button"
            className="btn btn--ghost"
            onClick={() => {
              if (window.confirm("Reset all changes back to saved state?")) {
                setContent(savedContent);
              }
            }}
            disabled={!isDirty}
          >
            <span>Discard Changes</span>
          </button>
        </div>
      </div>
    </div>
  );
}
