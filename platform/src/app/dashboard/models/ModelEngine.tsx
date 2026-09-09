"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import {
  Cpu,
  ShieldCheck,
  CheckCircle,
  WarningCircle,
  ArrowsLeftRight,
  Key,
  Trash,
  ArrowRight,
  ArrowClockwise,
  LockKey,
  Sparkle,
  FloppyDisk,
} from "@phosphor-icons/react";
import styles from "./Models.module.css";

export interface ProviderData {
  slug: "anthropic" | "openai" | "gemini" | "mistral" | "openrouter";
  name: string;
  defaultModel: string;
  description: string;
  priority: number;
  contextWindow: string;
  bestFor: string;
  platformConfigured: boolean;
  byokConfigured: boolean;
  maskedKey: string | null;
  connectedAt: string | null;
  testedAt: string | null;
  status: "byok" | "platform" | "unconfigured";
}

export function ModelEngine({ initialProviders }: { initialProviders: ProviderData[] }) {
  const [providers, setProviders] = useState<ProviderData[]>(initialProviders);
  const [activeInputProvider, setActiveInputProvider] = useState<string | null>(null);
  const [keyInput, setKeyInput] = useState<string>("");
  const [notification, setNotification] = useState<{ type: "success" | "error"; message: string } | null>(null);
  const [isPending, startTransition] = useTransition();

  const activeChain = providers.filter((p) => p.status !== "unconfigured");

  async function handleSaveKey(providerSlug: ProviderData["slug"]) {
    if (!keyInput.trim()) return;
    setNotification(null);

    startTransition(async () => {
      try {
        const res = await fetch("/api/models/keys", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            provider: providerSlug,
            apiKey: keyInput.trim(),
          }),
        });

        const data = await res.json();
        if (!res.ok) {
          setNotification({ type: "error", message: data.error || "Failed to save API key." });
          return;
        }

        setProviders((prev) =>
          prev.map((p) =>
            p.slug === providerSlug
              ? {
                  ...p,
                  byokConfigured: true,
                  maskedKey: data.maskedKey,
                  status: "byok",
                  connectedAt: data.connectedAt,
                }
              : p
          )
        );

        setKeyInput("");
        setActiveInputProvider(null);
        setNotification({
          type: "success",
          message: `Saved BYOK key for ${providers.find((p) => p.slug === providerSlug)?.name}. Sessions will now use your key.`,
        });
      } catch (err) {
        setNotification({
          type: "error",
          message: err instanceof Error ? err.message : "Failed to connect to model service.",
        });
      }
    });
  }

  async function handleRevokeKey(providerSlug: ProviderData["slug"]) {
    if (!window.confirm("Remove your BYOK key for this provider? It will revert to the platform default if available.")) {
      return;
    }

    setNotification(null);
    startTransition(async () => {
      try {
        const res = await fetch("/api/models/keys", {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ provider: providerSlug }),
        });

        const data = await res.json();
        if (!res.ok) {
          setNotification({ type: "error", message: data.error || "Failed to revoke API key." });
          return;
        }

        setProviders((prev) =>
          prev.map((p) =>
            p.slug === providerSlug
              ? {
                  ...p,
                  byokConfigured: false,
                  maskedKey: null,
                  status: p.platformConfigured ? "platform" : "unconfigured",
                }
              : p
          )
        );

        setNotification({
          type: "success",
          message: `Revoked personal key for ${providers.find((p) => p.slug === providerSlug)?.name}.`,
        });
      } catch (err) {
        setNotification({
          type: "error",
          message: err instanceof Error ? err.message : "Failed to revoke key.",
        });
      }
    });
  }

  return (
    <div className={styles.page}>
      {/* Header */}
      <div className={styles.header}>
        <div className={styles.headerLeft}>
          <div className={styles.iconWrap}>
            <Cpu size={32} weight="duotone" />
          </div>
          <div>
            <div className={styles.titleRow}>
              <h1>Model Engine</h1>
              <span className={styles.badge}>BQ-04 Active</span>
            </div>
            <p className={styles.subtitle}>
              Multi-provider resilience, automated capacity failover, and Bring-Your-Own-Key (BYOK) credential management.
            </p>
          </div>
        </div>
        <Link href="/dashboard" className="btn btn--secondary">
          ← Dashboard
        </Link>
      </div>

      {/* Resilience Architecture Banner */}
      <div className={styles.resilienceBanner}>
        <div className={styles.bannerContent}>
          <ShieldCheck size={28} weight="duotone" className={styles.bannerIcon} />
          <div className={styles.bannerText}>
            <strong>Resilient Failover Pipeline:</strong> SkillOS automatically protects your sessions against 503 capacity outages
            and 429 rate limit spikes. If a provider is temporarily degraded, requests instantly failover upstream to the next healthy model in your chain.
          </div>
        </div>
      </div>

      {/* Notifications */}
      {notification && (
        <div
          className={`${styles.notification} ${
            notification.type === "success" ? styles.notificationSuccess : styles.notificationError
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

      {/* Fallback Chain Pipeline Visualizer */}
      <div className={styles.chainSection}>
        <div className={styles.chainHeader}>
          <div className={styles.chainTitle}>
            <ArrowsLeftRight size={20} weight="bold" />
            <span>Active Fallback Sequence</span>
          </div>
          <div className={styles.chainSubtitle}>
            {activeChain.length} provider{activeChain.length === 1 ? "" : "s"} ready in priority failover order
          </div>
        </div>

        <div className={styles.pipeline}>
          {providers.map((p, idx) => {
            const isLast = idx === providers.length - 1;
            const isConfigured = p.status !== "unconfigured";

            return (
              <div key={p.slug} style={{ display: "flex", alignItems: "center", gap: "var(--space-3)", flex: 1 }}>
                <div
                  className={`${styles.pipelineNode} ${isConfigured ? styles.pipelineNodeActive : ""}`}
                >
                  <div className={styles.pipelineNodeHeader}>
                    <span className={styles.priorityBadge}>Hop #{p.priority}</span>
                    <div
                      className={`${styles.statusIndicator} ${
                        p.status === "byok"
                          ? styles.statusIndicatorGreen
                          : p.status === "platform"
                          ? styles.statusIndicatorBlue
                          : ""
                      }`}
                      title={
                        p.status === "byok"
                          ? "BYOK Key Active"
                          : p.status === "platform"
                          ? "Platform Default Managed"
                          : "Standby (No Key)"
                      }
                    />
                  </div>
                  <div className={styles.nodeName}>{p.name}</div>
                  <div className={styles.nodeModel}>{p.defaultModel}</div>
                  <div className={styles.nodeTag}>
                    {p.status === "byok"
                      ? "User BYOK"
                      : p.status === "platform"
                      ? "Platform Managed"
                      : "Not Configured"}
                  </div>
                </div>

                {!isLast && (
                  <ArrowRight size={18} weight="bold" className={styles.pipelineArrow} />
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Provider Cards Grid */}
      <div className={styles.cardsGrid}>
        {providers.map((p) => {
          const isInputActive = activeInputProvider === p.slug;

          return (
            <div key={p.slug} className={styles.providerCard}>
              <div>
                <div className={styles.providerTop}>
                  <div className={styles.providerBrand}>
                    <div className={styles.providerIconWrap}>
                      <Cpu size={24} weight="duotone" />
                    </div>
                    <div>
                      <div className={styles.providerName}>{p.name}</div>
                      <div className={styles.providerModelCode}>{p.defaultModel}</div>
                    </div>
                  </div>

                  <span
                    className={`${styles.statusBadge} ${
                      p.status === "byok"
                        ? styles.statusBadgeByok
                        : p.status === "platform"
                        ? styles.statusBadgePlatform
                        : styles.statusBadgeNone
                    }`}
                  >
                    {p.status === "byok" && <CheckCircle size={14} weight="fill" />}
                    {p.status === "platform" && <Sparkle size={14} weight="fill" />}
                    {p.status === "byok"
                      ? "BYOK Active"
                      : p.status === "platform"
                      ? "Platform Default"
                      : "Unconfigured"}
                  </span>
                </div>

                <p className={styles.providerDesc}>{p.description}</p>

                <div className={styles.specsRow}>
                  <div>
                    <div className={styles.specLabel}>Context Window</div>
                    <div className={styles.specValue}>{p.contextWindow}</div>
                  </div>
                  <div>
                    <div className={styles.specLabel}>Failover Priority</div>
                    <div className={styles.specValue}>#{p.priority}</div>
                  </div>
                </div>
              </div>

              {/* BYOK Configuration Box */}
              <div className={styles.byokBox}>
                {p.byokConfigured && p.maskedKey ? (
                  <div>
                    <div className={styles.keyDisplay}>
                      <span className={styles.keyText}>{p.maskedKey}</span>
                      <div className={styles.keyActionButtons}>
                        <button
                          type="button"
                          className="btn btn--ghost btn--sm"
                          onClick={() => {
                            setActiveInputProvider(isInputActive ? null : p.slug);
                            setKeyInput("");
                          }}
                        >
                          <Key size={14} />
                          <span>Update</span>
                        </button>
                        <button
                          type="button"
                          className="btn btn--ghost btn--sm"
                          onClick={() => handleRevokeKey(p.slug)}
                          disabled={isPending}
                          title="Revoke key"
                        >
                          <Trash size={14} color="var(--color-danger, #ef4444)" />
                        </button>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div>
                    {!isInputActive && (
                      <button
                        type="button"
                        className="btn btn--secondary btn--sm"
                        style={{ width: "100%", justifyContent: "center" }}
                        onClick={() => {
                          setActiveInputProvider(p.slug);
                          setKeyInput("");
                        }}
                      >
                        <Key size={16} />
                        <span>Add Personal Key (BYOK)</span>
                      </button>
                    )}
                  </div>
                )}

                {/* Inline Add/Update Form */}
                {isInputActive && (
                  <div className={styles.byokForm}>
                    <input
                      type="password"
                      className={styles.byokInput}
                      placeholder={`Enter your ${p.name} API Key...`}
                      value={keyInput}
                      onChange={(e) => setKeyInput(e.target.value)}
                      autoFocus
                    />
                    <div className={styles.formButtons}>
                      <button
                        type="button"
                        className="btn btn--primary btn--sm"
                        onClick={() => handleSaveKey(p.slug)}
                        disabled={isPending || !keyInput.trim()}
                      >
                        {isPending ? (
                          <>
                            <ArrowClockwise size={14} className="spin" />
                            <span>Saving...</span>
                          </>
                        ) : (
                          <>
                            <FloppyDisk size={14} weight="bold" />
                            <span>Save Encrypted Key</span>
                          </>
                        )}
                      </button>
                      <button
                        type="button"
                        className="btn btn--ghost btn--sm"
                        onClick={() => {
                          setActiveInputProvider(null);
                          setKeyInput("");
                        }}
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Security Footer Notice */}
      <div style={{ display: "flex", alignItems: "center", gap: "var(--space-2)", color: "var(--text-secondary)", fontSize: "var(--text-xs)" }}>
        <LockKey size={16} weight="duotone" />
        <span>
          Security Assurance: BYOK credentials are encrypted with AES-256-GCM before database storage. Plaintext API keys are never exposed in logs or network responses.
        </span>
      </div>
    </div>
  );
}
