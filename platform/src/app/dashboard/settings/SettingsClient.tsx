"use client";

import { useEffect, useState } from "react";
import { useSession } from "next-auth/react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { CheckCircle, Cpu, DownloadSimple, FloppyDisk, Warning } from "@phosphor-icons/react";
import {
  DEFAULT_USER_MODEL_PROVIDER,
  normalizeUserModelProvider,
  USER_MODEL_PROVIDER_LABELS,
  USER_MODEL_PROVIDERS,
  USER_TEMPERATURE_MODES,
} from "@/lib/user-settings-constants";
import { getUserSettingsQueryKey, getUserSettingsQueryPolicy } from "@/lib/user-settings-query-policy";
import type { ModelProviderId } from "@/lib/model-provider-catalog";
import styles from "./Settings.module.css";

interface ProviderCredentialStatus {
  slug: ModelProviderId;
  name: string;
  platformConfigured: boolean;
  byokConfigured: boolean;
}

interface SettingsResponse {
  settings?: { defaultProvider?: string; temperatureMode?: string };
}

export function SettingsClient() {
  const { data: session, status } = useSession();
  const queryClient = useQueryClient();
  const userId = session?.user?.id;
  const [defaultProvider, setDefaultProvider] = useState<string>(DEFAULT_USER_MODEL_PROVIDER);
  const [temperatureMode, setTemperatureMode] = useState<string>("balanced");
  const [isSaving, setIsSaving] = useState(false);
  const [savedSuccess, setSavedSuccess] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [isExporting, setIsExporting] = useState(false);
  const [exportMessage, setExportMessage] = useState<string | null>(null);

  const settingsQuery = useQuery({
    ...getUserSettingsQueryPolicy(),
    queryKey: getUserSettingsQueryKey(userId ?? "anonymous"),
    enabled: status === "authenticated" && Boolean(userId),
    queryFn: async (): Promise<SettingsResponse> => {
      const response = await fetch("/api/user/settings", { cache: "no-store" });
      if (!response.ok) throw new Error(`Settings request failed with status ${response.status}`);
      return await response.json() as SettingsResponse;
    },
  });

  const providerQuery = useQuery({
    queryKey: ["model-provider-credentials", userId ?? "anonymous"],
    enabled: status === "authenticated" && Boolean(userId),
    queryFn: async (): Promise<ProviderCredentialStatus[]> => {
      const response = await fetch("/api/models/keys", { cache: "no-store" });
      if (!response.ok) throw new Error(`Provider status request failed with status ${response.status}`);
      const data = await response.json() as { providers?: ProviderCredentialStatus[] };
      if (!Array.isArray(data.providers)) throw new Error("Provider status response was invalid.");
      return data.providers;
    },
  });

  useEffect(() => {
    if (!settingsQuery.data?.settings) return;
    const savedSettings = settingsQuery.data.settings;
    if (savedSettings.defaultProvider) setDefaultProvider(normalizeUserModelProvider(savedSettings.defaultProvider));
    if (savedSettings.temperatureMode && USER_TEMPERATURE_MODES.includes(savedSettings.temperatureMode as (typeof USER_TEMPERATURE_MODES)[number])) {
      setTemperatureMode(savedSettings.temperatureMode);
    }
  }, [settingsQuery.data]);

  const availableProviders = providerQuery.data?.filter((provider) => provider.platformConfigured || provider.byokConfigured) ?? [];
  const anyProviderConfigured = availableProviders.length > 0;
  const providerStatusReady = providerQuery.isSuccess;
  const selectedProviderAvailable = defaultProvider === "resilient"
    ? anyProviderConfigured
    : availableProviders.some((provider) => provider.slug === defaultProvider);

  async function handleSave(event: React.FormEvent) {
    event.preventDefault();
    setIsSaving(true);
    setSavedSuccess(false);
    setSaveError(null);

    try {
      const response = await fetch("/api/user/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ defaultProvider, temperatureMode }),
      });
      const payload = await response.json() as { ok?: boolean; error?: string; settings?: Record<string, unknown> };
      if (!response.ok || !payload.ok) {
        setSaveError(payload.error ?? "Could not save model preferences.");
        return;
      }
      if (userId && payload.settings) {
        queryClient.setQueryData(getUserSettingsQueryKey(userId), { settings: payload.settings });
      }
      setSavedSuccess(true);
      window.setTimeout(() => setSavedSuccess(false), 3000);
    } catch {
      setSaveError("Network error. Check your connection and try again.");
    } finally {
      setIsSaving(false);
    }
  }

  async function handleExport() {
    setIsExporting(true);
    setExportMessage(null);

    try {
      const response = await fetch("/api/user/data-export", { cache: "no-store" });
      if (!response.ok) {
        const payload = await response.json().catch(() => null) as { error?: { message?: string } } | null;
        throw new Error(payload?.error?.message ?? "Your account export could not be prepared.");
      }

      const content = await response.blob();
      const downloadUrl = URL.createObjectURL(content);
      const anchor = document.createElement("a");
      anchor.href = downloadUrl;
      anchor.download = `skillos-account-export-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(downloadUrl);
      setExportMessage("Your account export was downloaded. Credentials and internal security records are excluded.");
    } catch (error) {
      setExportMessage(error instanceof Error ? error.message : "Your account export could not be prepared.");
    } finally {
      setIsExporting(false);
    }
  }

  return (
    <div className={styles.container}>
      <header className={styles.header}>
        <div style={{ display: "flex", alignItems: "center", gap: "var(--space-2)", marginBottom: "var(--space-2)" }}>
          <Link href="/dashboard" style={{ color: "var(--text-tertiary)", fontSize: "var(--text-sm)" }}>Dashboard</Link>
          <span aria-hidden="true" style={{ color: "var(--text-tertiary)", fontSize: "var(--text-xs)" }}>/</span>
          <span style={{ color: "var(--text-secondary)", fontSize: "var(--text-sm)" }}>Settings</span>
        </div>
        <h1 className={styles.title}>Model preferences</h1>
        <p className={styles.subtitle}>
          These preferences are applied to account-scoped requests through the shared model execution path. Direct provider integrations may use their own routing.
        </p>
      </header>

      {settingsQuery.isLoading && <p role="status">Loading saved preferences…</p>}
      {settingsQuery.isError && (
        <div role="alert" className={styles.sectionDesc}>
          <Warning size={18} /> Saved preferences could not be loaded. Use Retry to check again before editing them.
        </div>
      )}
      {(settingsQuery.isError || providerQuery.isError) && (
        <button type="button" className="btn btn--secondary btn--sm" onClick={() => void Promise.all([settingsQuery.refetch(), providerQuery.refetch()])}>
          Retry status check
        </button>
      )}
      {savedSuccess && (
        <div role="status" style={{ padding: "var(--space-4)", borderRadius: "var(--radius-md)", background: "rgba(34, 197, 94, 0.1)", border: "1px solid rgba(34, 197, 94, 0.3)", color: "#22c55e", display: "flex", alignItems: "center", gap: "var(--space-2)", marginBottom: "var(--space-6)" }}>
          <CheckCircle size={20} weight="bold" /> Preferences saved and applied to account-scoped shared model requests.
        </div>
      )}
      {saveError && (
        <div role="alert" style={{ padding: "var(--space-4)", borderRadius: "var(--radius-md)", background: "var(--error-subtle)", border: "1px solid var(--error-border)", color: "var(--error)", display: "flex", alignItems: "center", gap: "var(--space-2)", marginBottom: "var(--space-6)" }}>
          <Warning size={20} weight="bold" /> {saveError}
        </div>
      )}

      <form onSubmit={handleSave}>
        <section className={styles.card} aria-labelledby="model-preferences-heading">
          <div style={{ display: "flex", alignItems: "center", gap: "var(--space-3)", marginBottom: "var(--space-1)" }}>
            <Cpu size={22} color="var(--accent)" weight="duotone" aria-hidden="true" />
            <h2 id="model-preferences-heading" className={styles.sectionTitle}>Shared model execution</h2>
          </div>
          <p className={styles.sectionDesc}>
            A selected personal key is used only when the shared model path receives your account identity and routes to that provider. The configured-provider fallback uses platform credentials; provider access is not tested from this screen.
          </p>

          {providerQuery.isLoading && <p role="status">Loading provider credential status…</p>}
          {providerQuery.isError && <p role="alert" className={styles.settingHelp}>Provider credential status is unavailable. You can still review preferences, but cannot safely select an unverified provider.</p>}
          {providerStatusReady && !anyProviderConfigured && (
            <p className={styles.settingHelp}>
              No provider credentials are configured. Add a personal key on the <Link href="/dashboard/models">model credentials page</Link> or configure a platform provider before running model features.
            </p>
          )}

          <div className={styles.settingRow}>
            <div className={styles.settingInfo}>
              <label className={styles.settingLabel} htmlFor="default-model-provider">Default provider</label>
              <span className={styles.settingHelp}>Choices are enabled when a platform or personal credential is configured. Credential configuration does not prove provider connectivity.</span>
            </div>
            <select
              id="default-model-provider"
              className={styles.select}
              value={defaultProvider}
              onChange={(event) => setDefaultProvider(event.target.value)}
              disabled={!providerStatusReady || isSaving}
            >
              {USER_MODEL_PROVIDERS.map((provider) => {
                const configured = provider === "resilient" ? anyProviderConfigured : availableProviders.some((entry) => entry.slug === provider);
                return <option key={provider} value={provider} disabled={!configured}>{USER_MODEL_PROVIDER_LABELS[provider]}{configured ? "" : " (no credential configured)"}</option>;
              })}
            </select>
          </div>

          <div className={styles.settingRow}>
            <div className={styles.settingInfo}>
              <label className={styles.settingLabel} htmlFor="temperature-mode">Temperature mode</label>
              <span className={styles.settingHelp}>Used by shared model calls unless a call specifies its own value. Some Anthropic models accept only the provider default, so this setting does not change those calls.</span>
            </div>
            <select id="temperature-mode" className={styles.select} value={temperatureMode} onChange={(event) => setTemperatureMode(event.target.value)} disabled={isSaving}>
              <option value="precise">Precise</option>
              <option value="balanced">Balanced</option>
              <option value="creative">Creative</option>
            </select>
          </div>
        </section>

        <div style={{ display: "flex", justifyContent: "flex-end", marginBottom: "var(--space-10)" }}>
          <button type="submit" className="btn btn--primary" disabled={isSaving || !settingsQuery.isSuccess || !providerStatusReady || !selectedProviderAvailable} style={{ display: "inline-flex", alignItems: "center", gap: "var(--space-2)" }}>
            <FloppyDisk size={18} weight="bold" /> {isSaving ? "Saving…" : "Save preferences"}
          </button>
        </div>
      </form>

      <section className={styles.card} aria-labelledby="account-data-heading">
        <div style={{ display: "flex", alignItems: "center", gap: "var(--space-3)", marginBottom: "var(--space-1)" }}>
          <DownloadSimple size={22} color="var(--accent)" weight="duotone" aria-hidden="true" />
          <h2 id="account-data-heading" className={styles.sectionTitle}>Your account data</h2>
        </div>
        <p className={styles.sectionDesc}>
          Download a JSON copy of your profile, preferences, workflows, answers, recordings, usage, billing history, and other account-owned records. API-key hashes, provider tokens, encrypted connector credentials, private signing keys, and internal administrator audit records are never included. See the <Link href="/privacy">data-handling disclosure</Link> for the current boundaries.
        </p>
        <button type="button" className="btn btn--secondary" onClick={() => void handleExport()} disabled={isExporting || status !== "authenticated"} style={{ display: "inline-flex", alignItems: "center", gap: "var(--space-2)" }}>
          <DownloadSimple size={18} weight="bold" /> {isExporting ? "Preparing export…" : "Download account data"}
        </button>
        {exportMessage && <p role="status" className={styles.settingHelp} style={{ marginTop: "var(--space-3)" }}>{exportMessage}</p>}
      </section>
    </div>
  );
}
