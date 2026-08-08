"use client";

import { useState } from "react";
import { 
  ShieldCheck, 
  ShieldWarning, 
  CheckCircle, 
  XCircle, 
  Clock, 
  UserCheck, 
  MagnifyingGlass,
  CaretRight
} from "@phosphor-icons/react";
import { RevealSection } from "@/components/RevealSection";
import { JudgmentEvaluation } from "@/lib/judgment";

const INITIAL_EVALUATIONS: JudgmentEvaluation[] = [
  {
    id: "eval_99812",
    skillName: "devops-specialist",
    actionSummary: "Deploy staging build to AWS ECS cluster us-east-1",
    riskScore: 35,
    riskLevel: "MEDIUM",
    requiresApproval: false,
    complianceVerdict: "PASS",
    rationale: "Staging deployment. No production downtime risk detected.",
    timestamp: "2026-08-08T15:30:00Z",
    status: "AUTO_EXECUTED"
  },
  {
    id: "eval_99813",
    skillName: "database-specialist",
    actionSummary: "Drop legacy table 'users_v1_backup' on Production Postgres DB",
    riskScore: 88,
    riskLevel: "CRITICAL",
    requiresApproval: true,
    complianceVerdict: "WARNING",
    rationale: "Destructive schema operation on primary production database.",
    timestamp: "2026-08-08T15:42:10Z",
    status: "PENDING_APPROVAL"
  },
  {
    id: "eval_99814",
    skillName: "agentic-orchestrator",
    actionSummary: "Send bulk SMS notification to 15,000 M-Pesa customers",
    riskScore: 72,
    riskLevel: "HIGH",
    requiresApproval: true,
    complianceVerdict: "WARNING",
    rationale: "High financial & communication blast radius. External customer impact.",
    timestamp: "2026-08-08T15:50:04Z",
    status: "PENDING_APPROVAL"
  },
  {
    id: "eval_99815",
    skillName: "security-principles",
    actionSummary: "Rotate API signing keys and invalidate legacy sessions",
    riskScore: 20,
    riskLevel: "LOW",
    requiresApproval: false,
    complianceVerdict: "PASS",
    rationale: "Routine security maintenance. Complies with SOC2 rotation policy.",
    timestamp: "2026-08-08T14:15:00Z",
    status: "AUTO_EXECUTED"
  }
];

export default function JudgmentPage() {
  const [evaluations, setEvaluations] = useState<JudgmentEvaluation[]>(INITIAL_EVALUATIONS);

  const handleAction = (id: string, newStatus: "APPROVED" | "REJECTED") => {
    setEvaluations(prev =>
      prev.map(item => item.id === id ? { ...item, status: newStatus } : item)
    );
  };

  const pendingCount = evaluations.filter(e => e.status === "PENDING_APPROVAL").length;

  const getRiskBadge = (level: string) => {
    switch (level) {
      case "CRITICAL":
        return <span className="badge" style={{ background: "#EF444420", color: "#EF4444", borderColor: "#EF444440" }}>CRITICAL</span>;
      case "HIGH":
        return <span className="badge" style={{ background: "#F59E0B20", color: "#F59E0B", borderColor: "#F59E0B40" }}>HIGH</span>;
      case "MEDIUM":
        return <span className="badge" style={{ background: "#3B82F620", color: "#3B82F6", borderColor: "#3B82F640" }}>MEDIUM</span>;
      default:
        return <span className="badge badge--stable">LOW</span>;
    }
  };

  return (
    <div style={{ maxWidth: 1100, margin: "0 auto", paddingBottom: "var(--space-16)" }}>
      {/* Header */}
      <RevealSection>
        <header style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", marginBottom: "var(--space-8)" }}>
          <div>
            <span className="overline">Phase 4.4 Governance</span>
            <h1 style={{ fontSize: "var(--text-3xl)", fontWeight: 700, marginBottom: "var(--space-2)" }}>
              Judgment Layer & HITL Gates
            </h1>
            <p style={{ color: "var(--text-secondary)", fontSize: "var(--text-sm)", maxWidth: "60ch" }}>
              Audit agent execution risk scores, review compliance findings, and approve or block high-risk agent operations before execution.
            </p>
          </div>
          {pendingCount > 0 && (
            <div style={{ display: "flex", alignItems: "center", gap: 8, background: "#F59E0B15", border: "1px solid #F59E0B30", borderRadius: "var(--radius-full)", padding: "var(--space-2) var(--space-4)", fontSize: "var(--text-xs)", fontWeight: 600, color: "#F59E0B" }}>
              <Clock size={16} weight="bold" /> {pendingCount} Pending Approval Gates
            </div>
          )}
        </header>
      </RevealSection>

      {/* Evaluations List */}
      <div style={{ display: "flex", flexDirection: "column", gap: "var(--space-4)" }}>
        {evaluations.map((item, idx) => (
          <RevealSection key={item.id} delay={idx * 0.05}>
            <div 
              style={{
                background: "var(--bg-elevated)",
                border: "1px solid var(--border-subtle)",
                borderRadius: "var(--radius-xl)",
                padding: "var(--space-6)",
                display: "flex",
                flexDirection: "column",
                gap: "var(--space-4)",
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
                <div style={{ display: "flex", alignItems: "center", gap: "var(--space-3)" }}>
                  <div style={{
                    width: 44,
                    height: 44,
                    borderRadius: "50%",
                    background: item.riskLevel === "CRITICAL" || item.riskLevel === "HIGH" ? "#EF444415" : "var(--accent)15",
                    color: item.riskLevel === "CRITICAL" || item.riskLevel === "HIGH" ? "#EF4444" : "var(--accent)",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                  }}>
                    {item.riskLevel === "CRITICAL" || item.riskLevel === "HIGH" ? (
                      <ShieldWarning size={24} weight="duotone" />
                    ) : (
                      <ShieldCheck size={24} weight="duotone" />
                    )}
                  </div>
                  <div>
                    <h3 style={{ fontSize: "var(--text-base)", fontWeight: 600, marginBottom: 2 }}>{item.actionSummary}</h3>
                    <div style={{ fontSize: "var(--text-xs)", color: "var(--text-tertiary)", display: "flex", gap: 12 }}>
                      <span>Skill: <code style={{ color: "var(--text-secondary)" }}>{item.skillName}</code></span>
                      <span>ID: {item.id}</span>
                    </div>
                  </div>
                </div>

                <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                  {getRiskBadge(item.riskLevel)}
                  <span style={{ fontSize: "var(--text-xs)", fontFamily: "var(--font-mono)", color: "var(--text-tertiary)" }}>
                    Risk Score: {item.riskScore}/100
                  </span>
                </div>
              </div>

              <div style={{ background: "var(--surface-1)", borderRadius: "var(--radius-md)", padding: "var(--space-4)", fontSize: "var(--text-xs)", color: "var(--text-secondary)", lineHeight: 1.6 }}>
                <strong>Rationale:</strong> {item.rationale}
              </div>

              {/* Status Actions */}
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", paddingTop: "var(--space-2)" }}>
                <span style={{ fontSize: "var(--text-xs)", color: "var(--text-tertiary)" }}>
                  Timestamp: {new Date(item.timestamp).toLocaleString()}
                </span>

                <div>
                  {item.status === "PENDING_APPROVAL" ? (
                    <div style={{ display: "flex", gap: "var(--space-3)" }}>
                      <button 
                        onClick={() => handleAction(item.id, "REJECTED")}
                        className="btn btn--outline btn--sm"
                        style={{ borderColor: "#EF444440", color: "#EF4444" }}
                      >
                        <XCircle size={16} weight="bold" /> Reject
                      </button>
                      <button 
                        onClick={() => handleAction(item.id, "APPROVED")}
                        className="btn btn--primary btn--sm"
                      >
                        <CheckCircle size={16} weight="bold" /> Approve & Execute
                      </button>
                    </div>
                  ) : (
                    <span style={{ 
                      fontSize: "var(--text-xs)", 
                      fontWeight: 600, 
                      display: "flex", 
                      alignItems: "center", 
                      gap: 6,
                      color: item.status === "APPROVED" || item.status === "AUTO_EXECUTED" ? "var(--accent)" : "#EF4444"
                    }}>
                      {item.status === "APPROVED" && <UserCheck size={16} />}
                      {item.status === "AUTO_EXECUTED" && <CheckCircle size={16} />}
                      {item.status === "REJECTED" && <XCircle size={16} />}
                      {item.status.replace("_", " ")}
                    </span>
                  )}
                </div>
              </div>

            </div>
          </RevealSection>
        ))}
      </div>
    </div>
  );
}
