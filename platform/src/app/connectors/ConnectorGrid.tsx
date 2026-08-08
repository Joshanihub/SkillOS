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

const CATEGORIES = ["All", "Developer Tools", "Communication", "Productivity", "Finance", "Data"];

interface ConnectorProps {
  id: string;
  name: string;
  slug: string;
  description: string;
  category: string;
  status: string;
  region: string | null;
  logoUrl: string | null;
  isPremium: boolean;
}

export function ConnectorGrid({ connectors, userPlan }: { connectors: ConnectorProps[], userPlan: string }) {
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
      <div style={{ display: "flex", gap: "var(--space-2)", overflowX: "auto", paddingBottom: "var(--space-4)", marginBottom: "var(--space-8)", scrollbarWidth: "none" }}>
        {CATEGORIES.map(cat => (
          <button
            key={cat}
            onClick={() => setActiveCategory(cat)}
            className={`btn btn--sm ${activeCategory === cat ? "btn--primary" : "btn--secondary"}`}
            style={{ borderRadius: "var(--radius-full)" }}
          >
            {cat}
          </button>
        ))}
      </div>

      {/* Grid */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(300px, 1fr))", gap: "var(--space-4)" }}>
        {filtered.map((c, i) => (
          <RevealSection key={c.id} delay={i * 0.05} variant="scale">
            <Link
              href={c.status === "coming_soon" ? "#" : `/dashboard/api-keys?connector=${c.slug}`}
              onClick={(e) => handleConnect(e, c)}
              style={{
                display: "flex",
                flexDirection: "column",
                height: "100%",
                padding: "var(--space-6)",
                background: "var(--bg-elevated)",
                border: "1px solid var(--border-subtle)",
                borderRadius: "var(--radius-xl)",
                position: "relative",
                overflow: "hidden",
                transition: "all 0.3s cubic-bezier(0.16,1,0.3,1)",
                opacity: c.status === "coming_soon" ? 0.6 : 1,
                cursor: c.status === "coming_soon" ? "not-allowed" : "pointer",
              }}
              className="connector-card"
            >
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: "var(--space-4)" }}>
                <div style={{ color: "var(--text-primary)" }}>
                  {getIcon(c.slug)}
                </div>
                {c.isPremium && (
                  <span className="badge" style={{ background: "var(--accent)20", color: "var(--accent)", borderColor: "var(--accent)40" }}>
                    <LockKey size={12} weight="bold" style={{ marginRight: 4 }} /> Premium
                  </span>
                )}
                {c.status === "coming_soon" && (
                  <span className="badge badge--stable">Soon</span>
                )}
              </div>
              
              <h3 style={{ fontSize: "var(--text-lg)", fontWeight: 600, marginBottom: "var(--space-2)" }}>{c.name}</h3>
              <p style={{ fontSize: "var(--text-sm)", color: "var(--text-secondary)", lineHeight: 1.6, flexGrow: 1 }}>
                {c.description}
              </p>

              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginTop: "var(--space-6)" }}>
                <span style={{ fontSize: "var(--text-xs)", color: "var(--text-tertiary)", fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.05em" }}>
                  {c.category}
                </span>
                {c.status === "active" && (
                  <span style={{ fontSize: "var(--text-xs)", color: "var(--text-primary)", fontWeight: 600, display: "flex", alignItems: "center", gap: 4 }}>
                    Connect <CaretRight size={12} weight="bold" />
                  </span>
                )}
              </div>
            </Link>
          </RevealSection>
        ))}
      </div>

      <style>{`
        .connector-card:hover {
          border-color: var(--border-default);
          transform: translateY(-4px);
          box-shadow: var(--shadow-lg);
        }
      `}</style>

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
