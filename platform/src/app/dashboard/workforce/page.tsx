"use client";

import { useState } from "react";
import { 
  UsersThree, 
  Rocket, 
  CheckCircle, 
  Clock, 
  Cpu, 
  CaretRight,
  ShieldCheck,
  Lightning,
  Sparkle
} from "@phosphor-icons/react";
import { RevealSection } from "@/components/RevealSection";
import { TEAM_TEMPLATES, AgentTeamTemplate } from "@/lib/workforce";

export default function WorkforcePage() {
  const [selectedTeam, setSelectedTeam] = useState<AgentTeamTemplate>(TEAM_TEMPLATES[0]);
  const [activeDeployment, setActiveDeployment] = useState<string | null>(null);

  const handleDeploy = (teamId: string) => {
    setActiveDeployment(teamId);
    setTimeout(() => {
      // Deployment simulated
    }, 1500);
  };

  return (
    <div style={{ maxWidth: 1200, margin: "0 auto", paddingBottom: "var(--space-16)" }}>
      {/* Header */}
      <RevealSection>
        <header style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", marginBottom: "var(--space-8)" }}>
          <div>
            <span className="overline">Phase 5.3 Workforce</span>
            <h1 style={{ fontSize: "var(--text-3xl)", fontWeight: 700, marginBottom: "var(--space-2)" }}>
              Agent as a Service (AaaS)
            </h1>
            <p style={{ color: "var(--text-secondary)", fontSize: "var(--text-sm)", maxWidth: "65ch" }}>
              Deploy coordinated AI Agent Teams powered by specialized SkillOS skills. Teams execute complex multi-skill workflows autonomously under human oversight.
            </p>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 8, background: "var(--accent)15", border: "1px solid var(--accent)30", borderRadius: "var(--radius-full)", padding: "var(--space-2) var(--space-4)", fontSize: "var(--text-xs)", fontWeight: 600, color: "var(--accent)" }}>
            <UsersThree size={16} weight="bold" /> 3 Team Templates Available
          </div>
        </header>
      </RevealSection>

      {/* Grid Layout */}
      <div style={{ display: "grid", gridTemplateColumns: "1fr 380px", gap: "var(--space-8)", alignItems: "start" }}>
        
        {/* Team Templates Cards */}
        <div style={{ display: "flex", flexDirection: "column", gap: "var(--space-4)" }}>
          {TEAM_TEMPLATES.map((team, idx) => (
            <RevealSection key={team.id} delay={idx * 0.05}>
              <div
                onClick={() => setSelectedTeam(team)}
                style={{
                  background: selectedTeam.id === team.id ? "var(--bg-surface)" : "var(--bg-elevated)",
                  border: `1px solid ${selectedTeam.id === team.id ? "var(--accent)" : "var(--border-subtle)"}`,
                  borderRadius: "var(--radius-xl)",
                  padding: "var(--space-6)",
                  cursor: "pointer",
                  transition: "all 0.2s cubic-bezier(0.16,1,0.3,1)",
                }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: "var(--space-3)" }}>
                  <div>
                    <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 4 }}>
                      <h3 style={{ fontSize: "var(--text-lg)", fontWeight: 600 }}>{team.name}</h3>
                      <span className="badge" style={{ background: "var(--accent)15", color: "var(--accent)", borderColor: "var(--accent)30" }}>
                        {team.badge}
                      </span>
                    </div>
                    <p style={{ fontSize: "var(--text-xs)", color: "var(--text-tertiary)" }}>{team.tagline}</p>
                  </div>

                  <button 
                    onClick={(e) => { e.stopPropagation(); handleDeploy(team.id); }}
                    className="btn btn--primary btn--sm"
                    style={{ gap: 6 }}
                  >
                    <Rocket size={14} weight="fill" />
                    {activeDeployment === team.id ? "Deploying..." : "Deploy Team"}
                  </button>
                </div>

                <p style={{ fontSize: "var(--text-sm)", color: "var(--text-secondary)", lineHeight: 1.6, marginBottom: "var(--space-4)" }}>
                  {team.description}
                </p>

                {/* Roles Pills */}
                <div style={{ display: "flex", flexWrap: "wrap", gap: "var(--space-2)", paddingTop: "var(--space-3)", borderTop: "1px solid var(--border-subtle)" }}>
                  {team.roles.map(role => (
                    <div key={role.id} style={{ display: "flex", alignItems: "center", gap: 6, background: "var(--surface-1)", border: "1px solid var(--border-subtle)", borderRadius: "var(--radius-md)", padding: "4px 10px", fontSize: "var(--text-xs)" }}>
                      <span>{role.icon}</span>
                      <span style={{ fontWeight: 500 }}>{role.title}</span>
                    </div>
                  ))}
                </div>
              </div>
            </RevealSection>
          ))}
        </div>

        {/* Selected Team Live Stream & Status */}
        <RevealSection delay={0.2}>
          <div style={{ background: "var(--bg-elevated)", border: "1px solid var(--border-subtle)", borderRadius: "var(--radius-2xl)", padding: "var(--space-6)" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: "var(--space-4)" }}>
              <Sparkle size={20} weight="duotone" color="var(--accent)" />
              <h3 style={{ fontSize: "var(--text-base)", fontWeight: 600 }}>
                {selectedTeam.name} Output Feed
              </h3>
            </div>

            <p style={{ fontSize: "var(--text-xs)", color: "var(--text-tertiary)", marginBottom: "var(--space-6)" }}>
              Live coordinated activity stream across assigned agent roles:
            </p>

            <div style={{ display: "flex", flexDirection: "column", gap: "var(--space-4)" }}>
              {selectedTeam.sampleOutput.map((item, i) => (
                <div key={i} style={{ background: "var(--surface-1)", borderRadius: "var(--radius-lg)", padding: "var(--space-4)", display: "flex", flexDirection: "column", gap: 6 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <span style={{ fontWeight: 600, fontSize: "var(--text-xs)", color: "var(--accent)" }}>{item.agent}</span>
                    <span style={{ fontSize: "var(--text-xs)", color: "var(--text-tertiary)" }}>{item.timestamp}</span>
                  </div>
                  <p style={{ fontSize: "var(--text-xs)", color: "var(--text-secondary)", margin: 0, lineHeight: 1.5 }}>
                    {item.action}
                  </p>
                  <div style={{ display: "flex", alignItems: "center", gap: 4, marginTop: 4, fontSize: "10px", fontWeight: 600, color: item.status === "COMPLETE" ? "var(--accent)" : "#F59E0B" }}>
                    {item.status === "COMPLETE" ? <CheckCircle size={12} weight="fill" /> : <Clock size={12} weight="bold" />}
                    {item.status}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </RevealSection>

      </div>
    </div>
  );
}
