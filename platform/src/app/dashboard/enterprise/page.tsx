"use client";

import { useState } from "react";
import { 
  BuildingOffice, 
  GlobeHemisphereEast, 
  Key, 
  Download, 
  Check, 
  ShieldCheck, 
  Sliders, 
  FileCode 
} from "@phosphor-icons/react";
import { RevealSection } from "@/components/RevealSection";

export default function EnterpriseDashboardPage() {
  const [selectedRegion, setSelectedRegion] = useState("eu-west-1");
  const [ssoProvider, setSsoProvider] = useState("okta");
  const [samlEntityId, setSamlEntityId] = useState("https://auth.enterprise.com/saml/metadata");
  const [copied, setCopied] = useState(false);

  const handleExportAudit = () => {
    const csvContent = `Timestamp,Agent,Skill,RiskLevel,Status,Region\n2026-08-08 15:30,devops-specialist,devops-specialist-v1.0.0,MEDIUM,AUTO_EXECUTED,${selectedRegion}\n2026-08-08 15:42,database-specialist,database-specialist-v1.0.0,CRITICAL,APPROVED,${selectedRegion}`;
    const blob = new Blob([csvContent], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `skillos-audit-log-${selectedRegion}.csv`;
    a.click();
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div style={{ maxWidth: 1100, margin: "0 auto", paddingBottom: "var(--space-16)" }}>
      {/* Header */}
      <RevealSection>
        <header style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", marginBottom: "var(--space-8)" }}>
          <div>
            <span className="overline">Phase 6 Enterprise</span>
            <h1 style={{ fontSize: "var(--text-3xl)", fontWeight: 700, marginBottom: "var(--space-2)" }}>
              Enterprise Governance & Data Residency
            </h1>
            <p style={{ color: "var(--text-secondary)", fontSize: "var(--text-sm)", maxWidth: "65ch" }}>
              Configure global data residency regions, single sign-on (SSO/SAML), and export audit compliance logs for SOC2, HIPAA, and ISO27001 auditors.
            </p>
          </div>

          <button onClick={handleExportAudit} className="btn btn--primary btn--sm" style={{ gap: 6 }}>
            {copied ? <Check size={14} color="var(--success)" /> : <Download size={14} />}
            {copied ? "Audit Exported" : "Export Audit Log (.CSV)"}
          </button>
        </header>
      </RevealSection>

      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "var(--space-8)", alignItems: "start" }}>
        
        {/* Data Residency Selector */}
        <RevealSection delay={0.1}>
          <div style={{ background: "var(--bg-elevated)", border: "1px solid var(--border-subtle)", borderRadius: "var(--radius-xl)", padding: "var(--space-6)", display: "flex", flexDirection: "column", gap: "var(--space-6)" }}>
            <div>
              <h3 style={{ display: "flex", alignItems: "center", gap: 8, fontSize: "var(--text-base)", fontWeight: 600, marginBottom: "var(--space-2)" }}>
                <GlobeHemisphereEast size={20} weight="duotone" color="var(--accent)" /> Data Residency Enforcer
              </h3>
              <p style={{ fontSize: "var(--text-xs)", color: "var(--text-secondary)", lineHeight: 1.6 }}>
                Enforces geographic boundaries for all skill activations, memory queries, and agent logging.
              </p>
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: "var(--space-3)" }}>
              {[
                { id: "eu-west-1", name: "Europe (Dublin — eu-west-1)", badge: "GDPR Compliant", desc: "Strict EU privacy shield & data sovereignty." },
                { id: "africa-nairobi", name: "Sub-Saharan Africa (Nairobi)", badge: "Kenya DPA 2019", desc: "Local African data residency & M-Pesa sandbox." },
                { id: "us-east-1", name: "United States (N. Virginia — us-east-1)", badge: "SOC2 / HIPAA", desc: "High-throughput US infrastructure." }
              ].map(region => (
                <div
                  key={region.id}
                  onClick={() => setSelectedRegion(region.id)}
                  style={{
                    background: selectedRegion === region.id ? "var(--surface-1)" : "transparent",
                    border: `1px solid ${selectedRegion === region.id ? "var(--accent)" : "var(--border-subtle)"}`,
                    borderRadius: "var(--radius-lg)",
                    padding: "var(--space-4)",
                    cursor: "pointer",
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center"
                  }}
                >
                  <div>
                    <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 2 }}>
                      <strong style={{ fontSize: "var(--text-sm)", color: "var(--text-primary)" }}>{region.name}</strong>
                      <span className="badge" style={{ background: "var(--accent)15", color: "var(--accent)", borderColor: "var(--accent)30", fontSize: "10px" }}>{region.badge}</span>
                    </div>
                    <p style={{ fontSize: "var(--text-xs)", color: "var(--text-tertiary)", margin: 0 }}>{region.desc}</p>
                  </div>
                  {selectedRegion === region.id && <Check size={18} color="var(--accent)" weight="bold" />}
                </div>
              ))}
            </div>
          </div>
        </RevealSection>

        {/* SSO & SAML Setup */}
        <RevealSection delay={0.2}>
          <div style={{ background: "var(--bg-elevated)", border: "1px solid var(--border-subtle)", borderRadius: "var(--radius-xl)", padding: "var(--space-6)", display: "flex", flexDirection: "column", gap: "var(--space-6)" }}>
            <div>
              <h3 style={{ display: "flex", alignItems: "center", gap: 8, fontSize: "var(--text-base)", fontWeight: 600, marginBottom: "var(--space-2)" }}>
                <Key size={20} weight="duotone" color="var(--accent)" /> SSO / SAML 2.0 Configuration
              </h3>
              <p style={{ fontSize: "var(--text-xs)", color: "var(--text-secondary)", lineHeight: 1.6 }}>
                Connect enterprise Identity Providers for SAML single sign-on and role mapping.
              </p>
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: "var(--space-4)" }}>
              <div>
                <label className="overline" style={{ display: "block", marginBottom: "var(--space-2)" }}>Identity Provider (IdP)</label>
                <select className="input" value={ssoProvider} onChange={e => setSsoProvider(e.target.value)} style={{ width: "100%" }}>
                  <option value="okta">Okta Enterprise</option>
                  <option value="azure">Azure AD / Entra ID</option>
                  <option value="auth0">Auth0 SSO</option>
                </select>
              </div>

              <div>
                <label className="overline" style={{ display: "block", marginBottom: "var(--space-2)" }}>SAML Issuer / Entity ID</label>
                <input type="text" className="input" value={samlEntityId} onChange={e => setSamlEntityId(e.target.value)} style={{ width: "100%" }} />
              </div>

              <div style={{ background: "var(--surface-1)", borderRadius: "var(--radius-md)", padding: "var(--space-4)", fontSize: "var(--text-xs)", color: "var(--text-secondary)" }}>
                <strong>ACS URL:</strong> <code style={{ color: "var(--accent)" }}>https://skillos.dev/api/auth/saml/callback</code>
              </div>

              <button className="btn btn--outline btn--sm" style={{ alignSelf: "flex-start" }}>
                Test SAML Connection
              </button>
            </div>
          </div>
        </RevealSection>

      </div>
    </div>
  );
}
