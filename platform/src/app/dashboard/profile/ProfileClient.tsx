"use client";

import { useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { signIn } from "next-auth/react";
import {
  User,
  EnvelopeSimple,
  GithubLogo,
  ShieldCheck,
  CreditCard,
  Key,
  PlugsConnected,
  GitFork,
  Brain,
  Lifebuoy,
  FloppyDisk,
  CheckCircle,
  WarningCircle,
  Lightning,
} from "@phosphor-icons/react";
import styles from "./Profile.module.css";
import type { PlanPresentation } from "@/lib/plan-presentation";

interface UserProfileData {
  id: string;
  name: string | null;
  email: string | null;
  image: string | null;
  bio: string | null;
  role: string;
  githubHandle: string | null;
  linkedProviders: string[];
  availableProviders: string[];
  createdAt: string;
  subscription: {
    plan: string;
    status: string;
    currentPeriodEnd: string | null;
  } | null;
  planPresentation: PlanPresentation;
  counts: {
    apiKeys: number;
    connectors: number;
    workflows: number;
    memoryRecords: number;
    supportTickets: number;
    skillActivations?: number;
  };
}

export function ProfileClient({ initialUser }: { initialUser: UserProfileData }) {
  const [name, setName] = useState(initialUser.name || "");
  const [bio, setBio] = useState(initialUser.bio || "");
  const [githubHandle, setGithubHandle] = useState(initialUser.githubHandle || "");
  const [isSaving, setIsSaving] = useState(false);
  const [statusMessage, setStatusMessage] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const plan = initialUser.planPresentation.plan;
  const initials = (name || initialUser.email || "U")
    .slice(0, 2)
    .toUpperCase();

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSaving(true);
    setStatusMessage(null);

    try {
      const res = await fetch("/api/user/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          bio: bio.trim() || null,
          githubHandle: githubHandle.trim() || null,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to update profile");
      }

      setStatusMessage({
        type: "success",
        text: "Your profile details have been saved successfully.",
      });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : "An unexpected error occurred.";
      setStatusMessage({ type: "error", text: message });
    } finally {
      setIsSaving(false);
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
          <span style={{ color: "var(--text-secondary)", fontSize: "var(--text-sm)" }}>Profile</span>
        </div>
        <h1 className={styles.title}>Developer Profile</h1>
        <p className={styles.subtitle}>
          Manage your developer identity, linked provider credentials, and workspace settings.
        </p>
      </header>

      <div className={styles.grid}>
        {/* Left Sidebar Card: Avatar & Summary */}
        <aside className={styles.sidebarCard}>
          <div className={styles.avatarWrapper}>
            {initialUser.image ? (
              <Image
                src={initialUser.image}
                alt={name || "User"}
                width={96}
                height={96}
                className={styles.avatarImg}
              />
            ) : (
              <span>{initials}</span>
            )}
          </div>

          <div>
            <h2 className={styles.userName}>{name || "Anonymous Developer"}</h2>
            <div className={styles.userEmail}>{initialUser.email}</div>
          </div>

          <div className={styles.badgeRow}>
            <span
              className={`${styles.roleBadge} ${
                initialUser.role === "admin" || initialUser.role === "platform_owner" ? styles.roleBadgeAdmin : ""
              }`}
            >
              {initialUser.role === "platform_owner" ? "Founder / Platform Owner" : initialUser.role === "admin" ? "Platform Admin" : "Developer"}
            </span>
            <span
              style={{
                fontSize: "var(--text-xs)",
                fontWeight: 700,
                textTransform: "uppercase",
                letterSpacing: "0.08em",
                padding: "4px 10px",
                borderRadius: "9999px",
                background: plan === "free" ? "var(--surface-2)" : "rgba(232, 96, 31, 0.15)",
                color: plan === "free" ? "var(--text-secondary)" : "var(--accent)",
              }}
            >
              {plan} tier
            </span>
            {initialUser.planPresentation.isOperator && (
              <span style={{ fontSize: "var(--text-xs)", color: "var(--text-secondary)" }}>
                Billing: {initialUser.planPresentation.purchasedSubscription.plan}
              </span>
            )}
          </div>

          {initialUser.planPresentation.isOperator ? (
            <section aria-label="Plan and access details" style={{ width: "100%", borderTop: "1px solid var(--border-subtle)", paddingTop: "var(--space-4)" }}>
              <h3 style={{ margin: "0 0 var(--space-3)" }}>Plan and access</h3>
              <dl style={{ display: "grid", gap: "var(--space-2)", margin: 0 }}>
                <div><dt>Founder access</dt><dd>{initialUser.planPresentation.founderAccess.active ? "Active" : "Not active"}</dd></div>
                <div><dt>Effective access plan</dt><dd>{plan} · {initialUser.planPresentation.effectiveAccess.source.replaceAll("_", " ")}</dd></div>
                <div><dt>Founder plan selection</dt><dd>{initialUser.planPresentation.founderSelection
                  ? `${initialUser.planPresentation.founderSelection.plan} · ${initialUser.planPresentation.founderSelection.nonExpiring ? "non-expiring" : `${new Date(initialUser.planPresentation.founderSelection.startsAt).toLocaleDateString()} – ${initialUser.planPresentation.founderSelection.endsAt ? new Date(initialUser.planPresentation.founderSelection.endsAt).toLocaleDateString() : "no end date"}`} · ${initialUser.planPresentation.founderSelection.status}`
                  : "None"}</dd></div>
                <div><dt>Purchased subscription</dt><dd>{initialUser.planPresentation.purchasedSubscription.plan} / {initialUser.planPresentation.purchasedSubscription.status} · {initialUser.planPresentation.purchasedSubscription.paymentProvider ?? "no billing provider"}</dd></div>
                <div><dt>Administrative overrides</dt><dd>{initialUser.planPresentation.administrativeOverrides.length === 0
                  ? "None active"
                  : initialUser.planPresentation.administrativeOverrides.map((override) => `${override.plan} until ${new Date(override.endsAt).toLocaleDateString()}`).join(", ")}</dd></div>
              </dl>
              {initialUser.planPresentation.founderAccess.active && <Link href="/admin/founder/subscriptions" className="btn btn--secondary btn--sm" style={{ marginTop: "var(--space-3)" }}>Manage founder plan selection</Link>}
            </section>
          ) : (
            <section aria-label="Your plan summary" style={{ width: "100%", borderTop: "1px solid var(--border-subtle)", paddingTop: "var(--space-4)" }}>
              <h3 style={{ margin: "0 0 var(--space-3)" }}>Your plan</h3>
              <dl style={{ display: "grid", gap: "var(--space-2)", margin: 0 }}>
                <div style={{ display: "flex", justifyContent: "space-between" }}>
                  <dt style={{ color: "var(--text-secondary)" }}>Current plan</dt>
                  <dd style={{ margin: 0, fontWeight: 600, textTransform: "capitalize" }}>{plan} tier</dd>
                </div>
                <div style={{ display: "flex", justifyContent: "space-between" }}>
                  <dt style={{ color: "var(--text-secondary)" }}>Status</dt>
                  <dd style={{ margin: 0, textTransform: "capitalize" }}>{initialUser.planPresentation.status}</dd>
                </div>
                {initialUser.planPresentation.currentPeriodEnd && (
                  <div style={{ display: "flex", justifyContent: "space-between" }}>
                    <dt style={{ color: "var(--text-secondary)" }}>Renewal date</dt>
                    <dd style={{ margin: 0 }}>{new Date(initialUser.planPresentation.currentPeriodEnd).toLocaleDateString()}</dd>
                  </div>
                )}
              </dl>
              <div style={{ marginTop: "var(--space-3)" }}>
                {plan === "free" ? (
                  <Link href="/pricing" className="btn btn--primary btn--sm">Upgrade plan</Link>
                ) : (
                  <Link href="/dashboard/subscription" className="btn btn--secondary btn--sm">Manage subscription</Link>
                )}
              </div>
            </section>
          )}

          {/* Workspace stats breakdown */}
          <div className={styles.statsOverview}>
            <div className={styles.statRow}>
              <span className={styles.statRowLabel} style={{ display: "flex", alignItems: "center", gap: 6 }}>
                <Key size={14} /> API Keys
              </span>
              <span className={styles.statRowValue}>{initialUser.counts.apiKeys}</span>
            </div>
            <div className={styles.statRow}>
              <span className={styles.statRowLabel} style={{ display: "flex", alignItems: "center", gap: 6 }}>
                <PlugsConnected size={14} /> Connectors
              </span>
              <span className={styles.statRowValue}>{initialUser.counts.connectors}</span>
            </div>
            <div className={styles.statRow}>
              <span className={styles.statRowLabel} style={{ display: "flex", alignItems: "center", gap: 6 }}>
                <GitFork size={14} /> Workflows
              </span>
              <span className={styles.statRowValue}>{initialUser.counts.workflows}</span>
            </div>
            <div className={styles.statRow}>
              <span className={styles.statRowLabel} style={{ display: "flex", alignItems: "center", gap: 6 }}>
                <Brain size={14} /> Memory Records
              </span>
              <span className={styles.statRowValue}>{initialUser.counts.memoryRecords}</span>
            </div>
            <div className={styles.statRow}>
              <span className={styles.statRowLabel} style={{ display: "flex", alignItems: "center", gap: 6 }}>
                <Lifebuoy size={14} /> Support Tickets
              </span>
              <span className={styles.statRowValue}>{initialUser.counts.supportTickets}</span>
            </div>
            <div className={styles.statRow}>
              <span className={styles.statRowLabel} style={{ display: "flex", alignItems: "center", gap: 6 }}>
                <Lightning size={14} /> Skill Activations
              </span>
              <span className={styles.statRowValue}>{initialUser.counts.skillActivations ?? 0}</span>
            </div>
          </div>

          <div style={{ width: "100%", borderTop: "1px solid var(--border-subtle)", paddingTop: "var(--space-4)" }}>
            <Link
              href="/dashboard/subscription"
              className="btn btn--secondary btn--sm"
              style={{ width: "100%", justifyContent: "center" }}
            >
              <CreditCard size={16} /> Manage Billing
            </Link>
          </div>
        </aside>

        {/* Right Main Card: Editable Information */}
        <main className={styles.mainCard}>
          <div>
            <h2 className={styles.sectionTitle}>Profile Information</h2>
            <p style={{ color: "var(--text-secondary)", fontSize: "var(--text-sm)", margin: 0 }}>
              Update your public display information and platform metadata.
            </p>
          </div>

          {statusMessage && (
            <div
              className={statusMessage.type === "success" ? styles.alertSuccess : styles.alertError}
              role="alert"
            >
              <div style={{ display: "flex", alignItems: "center", gap: "var(--space-2)" }}>
                {statusMessage.type === "success" ? (
                  <CheckCircle size={18} weight="bold" />
                ) : (
                  <WarningCircle size={18} weight="bold" />
                )}
                <span>{statusMessage.text}</span>
              </div>
            </div>
          )}

          <form onSubmit={handleSave} style={{ display: "flex", flexDirection: "column", gap: "var(--space-5)" }}>
            <div className={styles.formGroup}>
              <label htmlFor="profile-name" className={styles.formLabel}>
                Full Name
              </label>
              <input
                id="profile-name"
                type="text"
                className={styles.input}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Jane Doe"
                required
              />
            </div>

            <div className={styles.formGroup}>
              <label htmlFor="profile-email" className={styles.formLabel}>
                Email Address
              </label>
              <input
                id="profile-email"
                type="email"
                className={styles.input}
                value={initialUser.email || ""}
                disabled
                style={{ opacity: 0.7, cursor: "not-allowed" }}
              />
              <span className={styles.helpText}>
                Email is managed through your linked OAuth provider (GitHub / Google).
              </span>
            </div>

            <div className={styles.formGroup}>
              <label htmlFor="profile-github" className={styles.formLabel}>
                GitHub Username
              </label>
              <div style={{ position: "relative" }}>
                <input
                  id="profile-github"
                  type="text"
                  className={styles.input}
                  value={githubHandle}
                  onChange={(e) => setGithubHandle(e.target.value)}
                  placeholder="octocat"
                />
              </div>
              <span className={styles.helpText}>
                Used to link your skill contributions and registry author credentials.
              </span>
            </div>

            <div className={styles.formGroup}>
              <label htmlFor="profile-bio" className={styles.formLabel}>
                Biography & Developer Focus
              </label>
              <textarea
                id="profile-bio"
                className={styles.textarea}
                value={bio}
                onChange={(e) => setBio(e.target.value)}
                placeholder="Building autonomous agents for finance and legal engineering..."
                maxLength={500}
              />
              <span className={styles.helpText}>
                {bio.length} / 500 characters
              </span>
            </div>

            <div style={{ display: "flex", justifyContent: "flex-end", gap: "var(--space-3)", marginTop: "var(--space-2)" }}>
              <button
                type="submit"
                className="btn btn--primary"
                disabled={isSaving}
                style={{ display: "inline-flex", alignItems: "center", gap: "var(--space-2)" }}
              >
                <FloppyDisk size={18} weight="bold" />
                {isSaving ? "Saving changes..." : "Save Changes"}
              </button>
            </div>
          </form>

          <section style={{ borderTop: "1px solid var(--border-subtle)", paddingTop: "var(--space-6)" }} aria-labelledby="linked-accounts-heading">
            <h3 id="linked-accounts-heading" style={{ fontSize: "var(--text-base)", fontWeight: 600, color: "var(--text-primary)", marginBottom: "var(--space-2)" }}>
              Linked sign-in accounts
            </h3>
            <p style={{ color: "var(--text-secondary)", fontSize: "var(--text-sm)", margin: "0 0 var(--space-4)" }}>
              Connect a provider while signed in to this SkillOS account. If that provider is already linked to another SkillOS account, linking stops for review; accounts and their data are never merged here.
            </p>
            <div style={{ display: "flex", flexWrap: "wrap", gap: "var(--space-3)" }}>
              {(["google", "github"] as const).map((provider) => {
                const isLinked = initialUser.linkedProviders.includes(provider);
                const isAvailable = initialUser.availableProviders.includes(provider);
                const label = provider === "google" ? "Google" : "GitHub";

                return isLinked ? (
                  <span
                    key={provider}
                    className="btn btn--secondary btn--sm"
                    aria-label={`${label} account connected`}
                    style={{ display: "inline-flex", alignItems: "center", gap: "var(--space-2)" }}
                  >
                    <ShieldCheck size={16} weight="bold" /> {label} connected
                  </span>
                ) : isAvailable ? (
                  <button
                    key={provider}
                    type="button"
                    className="btn btn--secondary btn--sm"
                    onClick={() => void signIn(provider, { redirectTo: "/dashboard/profile" })}
                    aria-label={`Connect ${label} sign-in`}
                  >
                    {provider === "github" && <GithubLogo size={16} weight="fill" />}
                    Connect {label}
                  </button>
                ) : (
                  <span key={provider} className={styles.helpText}>
                    {label} sign-in is not configured.
                  </span>
                );
              })}
            </div>
          </section>

          {/* Quick Shortcuts Section */}
          <div style={{ borderTop: "1px solid var(--border-subtle)", paddingTop: "var(--space-6)" }}>
            <h3 style={{ fontSize: "var(--text-base)", fontWeight: 600, color: "var(--text-primary)", marginBottom: "var(--space-3)" }}>
              Account Shortcuts
            </h3>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: "var(--space-3)" }}>
              <Link
                href="/dashboard/api-keys"
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "var(--space-2)",
                  padding: "var(--space-3) var(--space-4)",
                  background: "var(--surface-1)",
                  borderRadius: "var(--radius-md)",
                  border: "1px solid var(--border-subtle)",
                  color: "var(--text-secondary)",
                  fontSize: "var(--text-sm)",
                  textDecoration: "none",
                }}
              >
                <Key size={16} color="var(--accent)" />
                Manage API Keys
              </Link>
              <Link
                href="/dashboard/connectors"
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "var(--space-2)",
                  padding: "var(--space-3) var(--space-4)",
                  background: "var(--surface-1)",
                  borderRadius: "var(--radius-md)",
                  border: "1px solid var(--border-subtle)",
                  color: "var(--text-secondary)",
                  fontSize: "var(--text-sm)",
                  textDecoration: "none",
                }}
              >
                <PlugsConnected size={16} color="var(--accent)" />
                Manage Connectors
              </Link>
              <Link
                href="/support"
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "var(--space-2)",
                  padding: "var(--space-3) var(--space-4)",
                  background: "var(--surface-1)",
                  borderRadius: "var(--radius-md)",
                  border: "1px solid var(--border-subtle)",
                  color: "var(--text-secondary)",
                  fontSize: "var(--text-sm)",
                  textDecoration: "none",
                }}
              >
                <Lifebuoy size={16} color="var(--accent)" />
                Get Support
              </Link>
            </div>
          </div>
        </main>
      </div>
    </div>
  );
}
