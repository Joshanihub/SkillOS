"use client";

import { useState } from "react";
import Link from "next/link";
import { RevealSection } from "@/components/RevealSection";
import { UpgradeModal } from "@/components/UpgradeModal";
import {
  GitMerge,
  SlackLogo,
  NotionLogo,
  StripeLogo,
  Database,
  GoogleDriveLogo,
  EnvelopeSimple,
  Coin,
  GlobeHemisphereEast,
  LockKey,
  CaretRight,
  Warning,
} from "@phosphor-icons/react";
import styles from "./Connectors.module.css";

const CATEGORIES = ["All", "Developer Tools", "Communication", "Productivity", "Finance", "Data"];

interface ConnectorProps {
  id: string;
  name: string;
  slug: string;
  description: string;
  category: string;
  authType: string;
  status: string;
  region: string | null;
  logoUrl: string | null;
  isPremium: boolean;
}

export function ConnectorGrid({
  connectors,
  userPlan,
  catalogAvailable,
  credentialStorageAvailable,
  lastViewedAt
}: {
  connectors: ConnectorProps[];
  userPlan: string;
  catalogAvailable: boolean;
  credentialStorageAvailable: boolean;
  lastViewedAt?: Date | null;
}) {
  const [activeCategory, setActiveCategory] = useState("All");
  const [search, setSearch] = useState("");
  const [showUpgrade, setShowUpgrade] = useState(false);
  const [selectedPremium, setSelectedPremium] = useState("");

  const query = search.toLowerCase().trim();
  const filtered = connectors.filter((c) => {
    const matchesCategory = activeCategory === "All" || c.category === activeCategory;
    const matchesSearch = !query ||
      c.name.toLowerCase().includes(query) ||
      c.description.toLowerCase().includes(query) ||
      c.category.toLowerCase().includes(query);
    return matchesCategory && matchesSearch;
  });

  const handleConnect = (e: React.MouseEvent, c: ConnectorProps) => {
    if (c.isPremium && userPlan === "free") {
      e.preventDefault();
      setSelectedPremium(c.name);
      setShowUpgrade(true);
    }
  };

  // Icon mapping based on slug
  const getIcon = (slug: string) => {
    switch (slug) {
      case "github": return <GitMerge size={32} weight="duotone" />;
      case "slack": return <SlackLogo size={32} weight="duotone" />;
      case "notion": return <NotionLogo size={32} weight="duotone" />;
      case "stripe": return <StripeLogo size={32} weight="duotone" />;
      case "postgresql":
      case "supabase":
      case "planetscale":
      case "neon": return <Database size={32} weight="duotone" />;
      case "google-drive": return <GoogleDriveLogo size={32} weight="duotone" />;
      case "sendgrid":
      case "resend": return <EnvelopeSimple size={32} weight="duotone" />;
      case "mpesa":
      case "paystack":
      case "flutterwave": return <GlobeHemisphereEast size={32} weight="duotone" />;
      default: return <Coin size={32} weight="duotone" />;
    }
  };

  return (
    <>
      {/* REPAIR 10: Warn when the connector encryption key is not configured.
          Without a valid CONNECTOR_ENCRYPTION_KEY, credential storage is
          disabled. This banner makes that visible instead of leaving the user
          to discover it at the individual card level. */}
      {!credentialStorageAvailable && (
        <div
          role="alert"
          style={{
            display: "flex",
            alignItems: "flex-start",
            gap: "0.75rem",
            padding: "1rem 1.25rem",
            marginBottom: "1.5rem",
            borderRadius: "var(--radius-md)",
            background: "var(--warning-subtle, #fffbeb)",
            border: "1px solid var(--warning-border, #fcd34d)",
            color: "var(--warning-text, #92400e)",
            fontSize: "var(--text-sm)",
            lineHeight: 1.6,
          }}
        >
          <Warning
            size={20}
            weight="fill"
            style={{ flexShrink: 0, marginTop: "0.125rem", color: "var(--warning, #d97706)" }}
            aria-hidden="true"
          />
          <div>
            <strong>Connector credentials unavailable.</strong>
            {" "}The <code style={{ fontFamily: "var(--font-mono)", fontSize: "0.85em" }}>CONNECTOR_ENCRYPTION_KEY</code> environment variable is missing or is set to all-zeroes. Set it to a unique 64-character hexadecimal value (see <code style={{ fontFamily: "var(--font-mono)", fontSize: "0.85em" }}>.env.example</code>) and redeploy to enable credential storage.
          </div>
        </div>
      )}

      {/* Search */}
      <div style={{ marginBottom: "var(--space-4)" }}>
        <input
          id="connector-search"
          type="search"
          placeholder="Search connectors…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          aria-label="Search connectors"
          style={{
            width: "100%",
            maxWidth: 420,
            display: "block",
            padding: "8px 14px",
            borderRadius: "var(--radius-md)",
            border: "1px solid var(--border-default)",
            background: "var(--bg-surface)",
            color: "var(--text-primary)",
            fontSize: "var(--text-sm)",
            outline: "none",
          }}
          onFocus={(e) => { e.currentTarget.style.borderColor = "var(--accent)"; e.currentTarget.style.boxShadow = "0 0 0 3px var(--accent-muted)"; }}
          onBlur={(e) => { e.currentTarget.style.borderColor = "var(--border-default)"; e.currentTarget.style.boxShadow = "none"; }}
        />
      </div>

      {/* Filters */}
      <div className={styles.filterList}>
        {CATEGORIES.map(cat => (
          <button
            key={cat}
            onClick={() => setActiveCategory(cat)}
            className={`btn btn--sm ${activeCategory === cat ? "btn--primary" : "btn--secondary"} ${styles.filterBtn}`}
          >
            {cat}
          </button>
        ))}
      </div>

      {/* Grid */}
      <div className={styles.connectorGrid}>
        {!catalogAvailable ? (
          <p className={styles.catalogMessage} role="status">The connector catalog cannot be reached. No connection action is available.</p>
        ) : filtered.length === 0 ? (
          <p className={styles.catalogMessage}>No connectors are available in this category.</p>
        ) : filtered.map((c, i) => {
          const supportsCredentialStorage = credentialStorageAvailable && c.status === "active" && c.authType !== "oauth2";
          const cardContent = <>
            <div className={styles.cardHeader}>
              <div className={styles.cardIcon}>
                {getIcon(c.slug)}
              </div>
              {c.isPremium && (
                <span className={`badge ${styles.premiumBadge}`}>
                  <LockKey size={12} weight="bold" style={{ marginRight: 4 }} /> Premium
                </span>
              )}
              {c.status === "coming_soon" && (
                <span className="badge badge--stable">Soon</span>
              )}
            </div>

            <h3 className={styles.cardTitle}>{c.name}</h3>
            <p className={styles.cardDesc}>
              {c.description}
            </p>

            <div className={styles.cardFooter}>
              <span className={styles.cardCategory}>
                {c.category}
              </span>
              {c.status === "active" && (
                <span className={styles.cardAction}>
                  {supportsCredentialStorage
                    ? <>Save credential <CaretRight size={12} weight="bold" /></>
                    : c.authType === "oauth2" ? "OAuth setup required" : "Credential storage setup required"}
                </span>
              )}
            </div>
          </>;

          return <RevealSection key={c.id} delay={i * 0.05} variant="scale">
            {supportsCredentialStorage ? (
              <Link
                href={`/dashboard/connectors?connector=${c.slug}`}
                onClick={(event) => handleConnect(event, c)}
                className={styles.connectorCard}
                id={`connector-${c.slug}`}
              >
                {cardContent}
              </Link>
            ) : (
              <article id={`connector-${c.slug}`} className={`${styles.connectorCard} ${styles["connectorCard--disabled"]}`} aria-label={`${c.name}: ${c.status === "coming_soon" ? "coming soon" : c.authType === "oauth2" ? "OAuth provider setup required" : "credential storage setup required"}`}>
                {cardContent}
              </article>
            )}
          </RevealSection>;
        })}
      </div>



      {/* Paywall Modal */}
      {showUpgrade && (
        <UpgradeModal
          featureName={`${selectedPremium} Connector`}
          onClose={() => setShowUpgrade(false)}
        />
      )}
    </>
  );
}
