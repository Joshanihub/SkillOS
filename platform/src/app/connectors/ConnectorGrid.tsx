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

export function ConnectorGrid({ connectors, userPlan, catalogAvailable, credentialStorageAvailable }: { connectors: ConnectorProps[]; userPlan: string; catalogAvailable: boolean; credentialStorageAvailable: boolean }) {
  const [activeCategory, setActiveCategory] = useState("All");
  const [showUpgrade, setShowUpgrade] = useState(false);
  const [selectedPremium, setSelectedPremium] = useState("");

  const filtered = activeCategory === "All"
    ? connectors
    : connectors.filter(c => c.category === activeCategory);

  const handleConnect = (e: React.MouseEvent, c: ConnectorProps) => {
    if (c.isPremium && userPlan === "free") {
      e.preventDefault();
      setSelectedPremium(c.name);
      setShowUpgrade(true);
    }
  };

  // Icon mapping based on slug
  const getIcon = (slug: string) => {
    switch(slug) {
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
              >
                {cardContent}
              </Link>
            ) : (
              <article className={`${styles.connectorCard} ${styles["connectorCard--disabled"]}`} aria-label={`${c.name}: ${c.status === "coming_soon" ? "coming soon" : c.authType === "oauth2" ? "OAuth provider setup required" : "credential storage setup required"}`}>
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
