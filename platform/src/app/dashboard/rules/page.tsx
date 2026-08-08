"use client";

import { useState } from "react";
import { 
  FileCode, 
  Copy, 
  Check, 
  Sparkle, 
  ShieldCheck, 
  BracketsCurly, 
  Bookmark, 
  FloppyDisk 
} from "@phosphor-icons/react";
import { RevealSection } from "@/components/RevealSection";

export default function RulesEditorPage() {
  const [projectName, setProjectName] = useState("My Next.js Application");
  const [environment, setEnvironment] = useState("Next.js 16 (App Router) + TypeScript");
  const [language, setLanguage] = useState("TypeScript");
  const [indentation, setIndentation] = useState("2 spaces");
  const [strictTypes, setStrictTypes] = useState(true);
  const [namingFiles, setNamingFiles] = useState("kebab-case");
  const [namingComponents, setNamingComponents] = useState("PascalCase");
  const [namingConstants, setNamingConstants] = useState("UPPER_SNAKE_CASE");
  const [architecturePattern, setArchitecturePattern] = useState("Modular Monolith");
  const [complianceRegime, setComplianceRegime] = useState("GDPR");
  const [copied, setCopied] = useState(false);

  // Preset configuration handler
  const applyPreset = (type: string) => {
    if (type === "healthcare") {
      setProjectName("Healthcare Portal");
      setEnvironment("React Native + Node.js (Express)");
      setLanguage("TypeScript");
      setArchitecturePattern("Clean Architecture");
      setComplianceRegime("HIPAA");
    } else if (type === "fintech") {
      setProjectName("Fintech API Gateway");
      setEnvironment("Go + PostgreSQL");
      setLanguage("Go");
      setArchitecturePattern("Domain Driven Design (DDD)");
      setComplianceRegime("PCI-DSS");
    } else {
      setProjectName("Standard SaaS Web App");
      setEnvironment("Next.js 16 (App Router) + TypeScript");
      setLanguage("TypeScript");
      setArchitecturePattern("Modular Monolith");
      setComplianceRegime("GDPR");
    }
  };

  const generatedYaml = `version: "1.0.0"
project:
  name: "${projectName}"
  environment: "${environment}"
  primary_language: "${language}"

coding_standards:
  indentation: "${indentation}"
  strict_types: ${strictTypes}
  naming_conventions:
    files: "${namingFiles}"
    components: "${namingComponents}"
    constants: "${namingConstants}"
  lint_preference: "ESLint + Prettier"

architecture:
  pattern: "${architecturePattern}"
  directory_structure: |
    - /src/app      # Frontend route endpoints
    - /src/components # Reusable UI components
    - /src/lib      # Pure functions & utility helpers
  state_management: "Zustand (client-side) + React Query"
  api_layer: "Server Actions / Route Handlers"

compliance:
  regime: "${complianceRegime}"
  pii_handling: |
    - Never log raw email, phone numbers, or billing info.
    - Encrypt sensitive data at rest using AES-256-GCM.

restrictions:
  forbidden_libraries:
    - "lodash" # Use native array methods
    - "moment" # Use date-fns or native Date
  forbidden_patterns:
    - "inline styles (must use globals.css or modules)"
    - "raw SQL queries without ORM bindings"`;

  const copyToClipboard = () => {
    navigator.clipboard.writeText(generatedYaml);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div style={{ maxWidth: 1200, margin: "0 auto", paddingBottom: "var(--space-16)" }}>
      {/* Header */}
      <RevealSection>
        <header style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", marginBottom: "var(--space-8)" }}>
          <div>
            <span className="overline">Phase 4.3 Features</span>
            <h1 style={{ fontSize: "var(--text-3xl)", fontWeight: 700, marginBottom: "var(--space-2)" }}>Project Rules Engine</h1>
            <p style={{ color: "var(--text-secondary)", fontSize: "var(--text-sm)", maxWidth: "60ch" }}>
              Define coding rules, architectural patterns, and compliance requirements. Export the file to your root project workspace as <code style={{ color: "var(--accent)" }}>skillos.rules.yaml</code>.
            </p>
          </div>
          <div style={{ display: "flex", gap: "var(--space-2)" }}>
            <button onClick={() => applyPreset("saas")} className="btn btn--outline btn--sm">SaaS Web Preset</button>
            <button onClick={() => applyPreset("healthcare")} className="btn btn--outline btn--sm">HIPAA Medical</button>
            <button onClick={() => applyPreset("fintech")} className="btn btn--outline btn--sm">PCI Fintech</button>
          </div>
        </header>
      </RevealSection>

      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "var(--space-8)", alignItems: "start" }}>
        
        {/* Editor Form */}
        <RevealSection delay={0.1}>
          <div style={{ background: "var(--bg-elevated)", border: "1px solid var(--border-subtle)", borderRadius: "var(--radius-2xl)", padding: "var(--space-8)", display: "flex", flexDirection: "column", gap: "var(--space-6)" }}>
            
            {/* Project Context */}
            <div>
              <h3 style={{ display: "flex", alignItems: "center", gap: 8, fontSize: "var(--text-base)", fontWeight: 600, marginBottom: "var(--space-4)" }}>
                <Bookmark size={20} weight="duotone" color="var(--accent)" /> Project Identity
              </h3>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "var(--space-4)" }}>
                <div>
                  <label className="overline" style={{ display: "block", marginBottom: "var(--space-2)" }}>Project Name</label>
                  <input type="text" className="input" value={projectName} onChange={e => setProjectName(e.target.value)} style={{ width: "100%" }} />
                </div>
                <div>
                  <label className="overline" style={{ display: "block", marginBottom: "var(--space-2)" }}>Environment / Stack</label>
                  <input type="text" className="input" value={environment} onChange={e => setEnvironment(e.target.value)} style={{ width: "100%" }} />
                </div>
              </div>
            </div>

            <hr style={{ border: 0, borderTop: "1px solid var(--border-subtle)" }} />

            {/* Coding Standards */}
            <div>
              <h3 style={{ display: "flex", alignItems: "center", gap: 8, fontSize: "var(--text-base)", fontWeight: 600, marginBottom: "var(--space-4)" }}>
                <BracketsCurly size={20} weight="duotone" color="var(--accent)" /> Coding Standards
              </h3>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "var(--space-4)", marginBottom: "var(--space-4)" }}>
                <div>
                  <label className="overline" style={{ display: "block", marginBottom: "var(--space-2)" }}>Primary Language</label>
                  <select className="input" value={language} onChange={e => setLanguage(e.target.value)} style={{ width: "100%" }}>
                    <option value="TypeScript">TypeScript</option>
                    <option value="JavaScript">JavaScript</option>
                    <option value="Go">GoLang</option>
                    <option value="Python">Python</option>
                  </select>
                </div>
                <div>
                  <label className="overline" style={{ display: "block", marginBottom: "var(--space-2)" }}>Indentation</label>
                  <select className="input" value={indentation} onChange={e => setIndentation(e.target.value)} style={{ width: "100%" }}>
                    <option value="2 spaces">2 spaces</option>
                    <option value="4 spaces">4 spaces</option>
                    <option value="Tabs">Tabs</option>
                  </select>
                </div>
              </div>

              <div style={{ display: "flex", alignItems: "center", gap: "var(--space-3)", marginBottom: "var(--space-4)" }}>
                <input type="checkbox" id="strict-types" checked={strictTypes} onChange={e => setStrictTypes(e.target.checked)} />
                <label htmlFor="strict-types" style={{ fontSize: "var(--text-sm)", fontWeight: 500 }}>Enforce Strict Type Checking</label>
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: "var(--space-3)" }}>
                <div>
                  <label className="overline" style={{ display: "block", marginBottom: "var(--space-1)" }}>Files</label>
                  <input type="text" className="input" value={namingFiles} onChange={e => setNamingFiles(e.target.value)} style={{ width: "100%" }} />
                </div>
                <div>
                  <label className="overline" style={{ display: "block", marginBottom: "var(--space-1)" }}>Components</label>
                  <input type="text" className="input" value={namingComponents} onChange={e => setNamingComponents(e.target.value)} style={{ width: "100%" }} />
                </div>
                <div>
                  <label className="overline" style={{ display: "block", marginBottom: "var(--space-1)" }}>Constants</label>
                  <input type="text" className="input" value={namingConstants} onChange={e => setNamingConstants(e.target.value)} style={{ width: "100%" }} />
                </div>
              </div>
            </div>

            <hr style={{ border: 0, borderTop: "1px solid var(--border-subtle)" }} />

            {/* Architecture & Compliance */}
            <div>
              <h3 style={{ display: "flex", alignItems: "center", gap: 8, fontSize: "var(--text-base)", fontWeight: 600, marginBottom: "var(--space-4)" }}>
                <ShieldCheck size={20} weight="duotone" color="var(--accent)" /> Architecture & Security
              </h3>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "var(--space-4)" }}>
                <div>
                  <label className="overline" style={{ display: "block", marginBottom: "var(--space-2)" }}>Architectural Pattern</label>
                  <input type="text" className="input" value={architecturePattern} onChange={e => setArchitecturePattern(e.target.value)} style={{ width: "100%" }} />
                </div>
                <div>
                  <label className="overline" style={{ display: "block", marginBottom: "var(--space-2)" }}>Regulatory Regime</label>
                  <select className="input" value={complianceRegime} onChange={e => setComplianceRegime(e.target.value)} style={{ width: "100%" }}>
                    <option value="GDPR">GDPR (Europe)</option>
                    <option value="HIPAA">HIPAA (Healthcare)</option>
                    <option value="PCI-DSS">PCI-DSS (Fintech)</option>
                    <option value="Kenya DPA 2019">Kenya DPA 2019</option>
                    <option value="None">None (Global-standard)</option>
                  </select>
                </div>
              </div>
            </div>

          </div>
        </RevealSection>

        {/* YAML Live Preview */}
        <RevealSection delay={0.2}>
          <div style={{ background: "var(--bg-code)", border: "1px solid var(--border-strong)", borderRadius: "var(--radius-2xl)", overflow: "hidden", position: "relative" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "var(--space-4) var(--space-6)", background: "var(--surface-1)", borderBottom: "1px solid var(--border-strong)" }}>
              <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: "var(--text-xs)", fontFamily: "var(--font-mono)", color: "var(--text-secondary)" }}>
                <FileCode size={16} /> skillos.rules.yaml
              </div>
              <button 
                onClick={copyToClipboard}
                className="btn btn--secondary btn--sm"
                style={{ gap: 6 }}
              >
                {copied ? <Check size={14} color="var(--success)" /> : <Copy size={14} />}
                {copied ? "Copied" : "Copy YAML"}
              </button>
            </div>
            
            <pre style={{ margin: 0, padding: "var(--space-6)", overflowX: "auto", fontSize: "var(--text-xs)", fontFamily: "var(--font-mono)", lineHeight: 1.6, color: "#E0E0E0", maxHeight: 520 }}>
              {generatedYaml}
            </pre>
          </div>
        </RevealSection>

      </div>
    </div>
  );
}
