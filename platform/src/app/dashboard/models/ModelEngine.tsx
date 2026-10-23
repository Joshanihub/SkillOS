"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import {
  CheckCircle,
  Cpu,
  FloppyDisk,
  Key,
  LockKey,
  Trash,
  WarningCircle,
} from "@phosphor-icons/react";
import type { ModelProviderId } from "@/lib/model-provider-catalog";
import styles from "./Models.module.css";
import { LocalModelPanel } from "./LocalModelPanel";

export interface ProviderData {
  slug: ModelProviderId;
  name: string;
  platformConfigured: boolean;
  byokConfigured: boolean;
  maskedKey: string | null;
  connectedAt: string | null;
  status: "byok" | "platform" | "unconfigured";
  credentialStatusKnown: boolean;
}

type Notification = { type: "success" | "error"; message: string };

export function ModelEngine({
  initialProviders,
  credentialLoadError,
}: {
  initialProviders: ProviderData[];
  credentialLoadError: boolean;
}) {
  const [providers, setProviders] = useState<ProviderData[]>(initialProviders);
  const [activeInputProvider, setActiveInputProvider] = useState<ModelProviderId | null>(null);
  const [keyInput, setKeyInput] = useState("");
  const [notification, setNotification] = useState<Notification | null>(null);
  const [isPending, startTransition] = useTransition();

  async function handleSaveKey(providerSlug: ModelProviderId) {
    const apiKey = keyInput.trim();
    if (!apiKey) return;
    setNotification(null);

    startTransition(async () => {
      try {
        const response = await fetch("/api/models/keys", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ provider: providerSlug, apiKey }),
        });
        const data = await response.json();
        if (!response.ok) {
          setNotification({ type: "error", message: data.error || "The provider key could not be saved." });
          return;
        }

        setProviders((current) => current.map((provider) =>
          provider.slug === providerSlug
            ? {
                ...provider,
                byokConfigured: true,
                maskedKey: data.maskedKey,
                status: "byok",
                connectedAt: data.connectedAt,
                credentialStatusKnown: true,
              }
            : provider,
        ));
        setKeyInput("");
        setActiveInputProvider(null);
        setNotification({
          type: "success",
          message: `Encrypted ${providers.find((provider) => provider.slug === providerSlug)?.name} key saved. This confirms storage only; no provider connectivity test was run.`,
        });
      } catch {
        setNotification({ type: "error", message: "The provider key could not be saved. Check your connection and try again." });
      }
    });
  }

  async function handleRevokeKey(providerSlug: ModelProviderId) {
    if (!window.confirm("Remove the stored personal key for this provider?")) return;
    setNotification(null);

    startTransition(async () => {
      try {
        const response = await fetch("/api/models/keys", {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ provider: providerSlug }),
        });
        const data = await response.json();
        if (!response.ok) {
          setNotification({ type: "error", message: data.error || "The provider key could not be removed." });
          return;
        }

        setProviders((current) => current.map((provider) =>
          provider.slug === providerSlug
            ? {
                ...provider,
                byokConfigured: false,
                maskedKey: null,
                connectedAt: null,
                status: provider.platformConfigured ? "platform" : "unconfigured",
                credentialStatusKnown: true,
              }
            : provider,
        ));
        setNotification({ type: "success", message: "The stored personal key was removed." });
      } catch {
        setNotification({ type: "error", message: "The provider key could not be removed. Check your connection and try again." });
      }
    });
  }

  return (
    <main className={styles.page}>
      <div className={styles.header}>
        <div className={styles.headerLeft}>
          <div className={styles.iconWrap} aria-hidden="true"><Cpu size={32} weight="duotone" /></div>
          <div>
            <div className={styles.titleRow}><h1>Model credentials</h1></div>
            <p className={styles.subtitle}>
              Review platform credential configuration and store or remove a personal provider key.
            </p>
          </div>
        </div>
        <Link href="/dashboard" className="btn btn--secondary">← Dashboard</Link>
      </div>

      {credentialLoadError && (
        <div className={`${styles.notification} ${styles.notificationError}`} role="alert">
          <WarningCircle size={20} weight="fill" />
          <span>Some saved credential status could not be verified. Refresh after storage access is restored; do not assume a missing key is absent.</span>
        </div>
      )}

      {notification && (
        <div
          className={`${styles.notification} ${notification.type === "success" ? styles.notificationSuccess : styles.notificationError}`}
          role={notification.type === "error" ? "alert" : "status"}
        >
          {notification.type === "success" ? <CheckCircle size={20} weight="fill" /> : <WarningCircle size={20} weight="fill" />}
          <span>{notification.message}</span>
        </div>
      )}

      <section className={styles.cardsGrid} aria-label="Configured model providers">
        {providers.map((provider) => {
          const isInputActive = activeInputProvider === provider.slug;
          const statusText = provider.status === "byok"
            ? provider.credentialStatusKnown ? "Personal key stored" : "Personal key status unavailable"
            : provider.status === "platform"
              ? provider.credentialStatusKnown ? "Platform credential configured" : "Personal key status unavailable"
              : provider.credentialStatusKnown ? "No credential configured" : "Personal key status unavailable";
          const canChangeCredential = provider.credentialStatusKnown;

          return (
            <article key={provider.slug} className={styles.providerCard}>
              <div>
                <div className={styles.providerTop}>
                  <div className={styles.providerBrand}>
                    <div className={styles.providerIconWrap} aria-hidden="true"><Cpu size={24} weight="duotone" /></div>
                    <div>
                      <div className={styles.providerName}>{provider.name}</div>
                      <div className={styles.providerDesc}>{statusText}</div>
                    </div>
                  </div>
                  <span className={`${styles.statusBadge} ${!canChangeCredential ? styles.statusBadgeNone : provider.status === "byok" ? styles.statusBadgeByok : provider.status === "platform" ? styles.statusBadgePlatform : styles.statusBadgeNone}`}>
                    {!canChangeCredential ? "Status unknown" : provider.status === "byok" ? "Personal key" : provider.status === "platform" ? "Platform" : "Unconfigured"}
                  </span>
                </div>

                {provider.byokConfigured && provider.maskedKey && (
                  <div className={styles.keyDisplay}>
                    <span className={styles.keyText}>{provider.maskedKey}</span>
                    <div className={styles.keyActionButtons}>
                      <button type="button" className="btn btn--ghost btn--sm" onClick={() => { setActiveInputProvider(isInputActive ? null : provider.slug); setKeyInput(""); }} disabled={isPending || !canChangeCredential}>
                        <Key size={14} /><span>Update</span>
                      </button>
                      <button type="button" className="btn btn--ghost btn--sm" onClick={() => void handleRevokeKey(provider.slug)} disabled={isPending || !canChangeCredential} aria-label={`Remove ${provider.name} personal key`}>
                        <Trash size={14} color="var(--color-danger, #ef4444)" />
                      </button>
                    </div>
                  </div>
                )}

                {provider.byokConfigured && provider.connectedAt && (
                  <p className={styles.providerDesc}>Saved {new Date(provider.connectedAt).toLocaleString()}</p>
                )}
              </div>

              <div className={styles.byokBox}>
                {!isInputActive && (
                  <button
                    type="button"
                    className="btn btn--secondary btn--sm"
                    style={{ width: "100%", justifyContent: "center" }}
                    onClick={() => { setActiveInputProvider(provider.slug); setKeyInput(""); }}
                    disabled={isPending || !canChangeCredential}
                  >
                    <Key size={16} /><span>{provider.byokConfigured ? "Replace personal key" : "Add personal key"}</span>
                  </button>
                )}

                {!canChangeCredential && (
                  <p className={styles.providerDesc} role="status">
                    Credential storage could not be verified. Restore access and refresh before changing this provider key.
                  </p>
                )}

                {isInputActive && (
                  <div className={styles.byokForm}>
                    <label className="sr-only" htmlFor={`model-key-${provider.slug}`}>{provider.name} API key</label>
                    <input
                      id={`model-key-${provider.slug}`}
                      type="password"
                      className={styles.byokInput}
                      placeholder={`Enter ${provider.name} API key`}
                      value={keyInput}
                      onChange={(event) => setKeyInput(event.target.value)}
                      autoComplete="off"
                      spellCheck={false}
                      maxLength={256}
                    />
                    <p className={styles.providerDesc}>Enter at least 8 characters. The value is encrypted before it is stored.</p>
                    <div className={styles.formButtons}>
                      <button type="button" className="btn btn--primary btn--sm" onClick={() => void handleSaveKey(provider.slug)} disabled={isPending || keyInput.trim().length < 8}>
                        <FloppyDisk size={14} weight="bold" /><span>{isPending ? "Saving…" : "Save encrypted key"}</span>
                      </button>
                      <button type="button" className="btn btn--ghost btn--sm" onClick={() => { setActiveInputProvider(null); setKeyInput(""); }} disabled={isPending}>Cancel</button>
                    </div>
                  </div>
                )}
              </div>
            </article>
          );
        })}
      </section>

      <LocalModelPanel />

      <div style={{ display: "flex", alignItems: "flex-start", gap: "var(--space-2)", color: "var(--text-secondary)", fontSize: "var(--text-xs)" }}>
        <LockKey size={16} weight="duotone" aria-hidden="true" />
        <span>
          Personal keys are encrypted with AES-256-GCM before database storage and this page returns masked values. Select a provider in <Link href="/dashboard/settings">Model preferences</Link> to route account-scoped calls through the shared model path to that key. Saving a key does not test provider access or imply all model features use it.
        </span>
      </div>
    </main>
  );
}
