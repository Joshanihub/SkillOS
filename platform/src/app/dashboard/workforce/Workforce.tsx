"use client";

import { useEffect, useState, useTransition } from "react";
import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  UsersThree,
  Plus,
  Trash,
  ShieldCheck,
  CheckCircle,
  WarningCircle,
  UserPlus,
  Buildings,
  Robot,
  Plugs,
  Sparkle,
  ArrowClockwise,
  ArrowRight,
  UserSwitch,
  Check,
  X,
} from "@phosphor-icons/react";
import styles from "./Workforce.module.css";
import type { OrgUsageStats } from "@/lib/aggregated-stats";
import { getOrgUsageQueryKey, getOrgUsageQueryPolicy } from "@/lib/org-usage-query-policy";

export interface OrgMember {
  id: string;
  userId: string;
  name: string;
  email: string;
  image: string | null;
  role: string;
  joinedAt: string | null;
}

export interface OrgWorkflow {
  id: string;
  name: string;
  status: string;
  triggerType: string;
  updatedAt: Date | string;
}

export interface OrganizationData {
  membershipId: string;
  myRole: string;
  joinedAt: string | null;
  id: string;
  name: string;
  slug: string;
  description: string | null;
  plan: string;
  verified: boolean;
  createdAt: string;
  memberCount: number;
  members: OrgMember[];
  workflows: OrgWorkflow[];
  connectorCount: number;
}

const AGENT_PRESETS = [
  {
    name: "Fact-Checker & Research Analyst",
    skill: "fact_checker",
    description: "Crawls live domain sources, validates citations, and verifies claim receipts.",
  },
  {
    name: "Architecture & Security Auditor",
    skill: "software_architect",
    description: "Reviews code changes, dependency trees, and checks for regression vulnerabilities.",
  },
  {
    name: "Hallucination Guard",
    skill: "hallucination_guard",
    description: "Evaluates AI outputs against ground truth data before ship-ready signoff.",
  },
  {
    name: "Compliance & Operations Officer",
    skill: "compliance_officer",
    description: "Enforces data residency, regulatory guardrails, and decision logging.",
  },
];

export function Workforce({
  initialOrgs,
  currentUserId,
  invitationToken,
  initialUsage,
}: {
  initialOrgs: OrganizationData[];
  currentUserId: string;
  invitationToken?: string;
  initialUsage?: OrgUsageStats | null;
}) {
  const router = useRouter();
  const [orgs, setOrgs] = useState<OrganizationData[]>(initialOrgs);
  const [activeOrgId, setActiveOrgId] = useState<string>(initialOrgs[0]?.id ?? "");
  const orgUsageQuery = useQuery({
    ...getOrgUsageQueryPolicy(),
    queryKey: getOrgUsageQueryKey(currentUserId, activeOrgId || "none"),
    enabled: Boolean(activeOrgId),
    initialData: activeOrgId === initialOrgs[0]?.id ? initialUsage ?? undefined : undefined,
    queryFn: async (): Promise<OrgUsageStats> => {
      const response = await fetch(`/api/orgs/${encodeURIComponent(activeOrgId)}/usage`);
      if (!response.ok) throw new Error(`Organization usage request failed with status ${response.status}`);
      const payload = await response.json() as { stats?: OrgUsageStats };
      if (!payload.stats) throw new Error("Organization usage response did not include stats.");
      return payload.stats;
    },
  });
  const orgUsage = orgUsageQuery.data ?? null;
  const [showCreateOrg, setShowCreateOrg] = useState(false);
  const [showInviteMember, setShowInviteMember] = useState(false);
  const [showAssignAgent, setShowAssignAgent] = useState(false);

  // Transfer modal state
  const [transferAgent, setTransferAgent] = useState<OrgMember | null>(null);
  const [transferTargetUserId, setTransferTargetUserId] = useState<string>("");
  const [transferNotes, setTransferNotes] = useState("");

  // Agent form state
  const [customAgentName, setCustomAgentName] = useState("");
  const [customAgentSkill, setCustomAgentSkill] = useState("fact_checker");
  const [customAgentDescription, setCustomAgentDescription] = useState("");

  // Forms
  const [orgName, setOrgName] = useState("");
  const [orgDescription, setOrgDescription] = useState("");
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteRole, setInviteRole] = useState<"member" | "admin">("member");

  const [notification, setNotification] = useState<{ type: "success" | "error"; message: string } | null>(null);
  const [isPending, startTransition] = useTransition();

  useEffect(() => {
    if (!invitationToken) return;
    let cancelled = false;
    void (async () => {
      try {
        const response = await fetch("/api/org-invitations/accept", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token: invitationToken }) });
        const payload = await response.json();
        if (cancelled) return;
        if (!response.ok) {
          setNotification({ type: "error", message: payload.error ?? "This invitation could not be accepted." });
          router.replace("/dashboard/workforce");
          return;
        }
        window.location.assign("/dashboard/workforce");
      } catch {
        if (!cancelled) {
          setNotification({ type: "error", message: "This invitation could not be accepted. Please try again." });
          router.replace("/dashboard/workforce");
        }
      }
    })();
    return () => { cancelled = true; };
  }, [invitationToken, router]);

  const activeOrg = orgs.find((o) => o.id === activeOrgId) || orgs[0] || null;
  const isOwnerOrAdmin = activeOrg?.myRole === "owner" || activeOrg?.myRole === "admin";

  const humanMembers = activeOrg ? activeOrg.members.filter((m) => m.role !== "agent") : [];
  const agentMembers = activeOrg ? activeOrg.members.filter((m) => m.role === "agent") : [];

  async function handleCreateOrg(e: React.FormEvent) {
    e.preventDefault();
    if (!orgName.trim()) return;
    setNotification(null);

    startTransition(async () => {
      try {
        const res = await fetch("/api/orgs", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: orgName.trim(),
            description: orgDescription.trim(),
          }),
        });

        const data = await res.json();
        if (!res.ok) {
          setNotification({ type: "error", message: data.error || "Failed to create organization." });
          return;
        }

        const newOrg: OrganizationData = {
          membershipId: "temp-" + Date.now(),
          myRole: "owner",
          joinedAt: new Date().toISOString(),
          id: data.org.id,
          name: data.org.name,
          slug: data.org.slug,
          description: data.org.description,
          plan: data.org.plan,
          verified: false,
          createdAt: new Date().toISOString(),
          memberCount: 1,
          members: [
            {
              id: "temp-mem-" + Date.now(),
              userId: currentUserId,
              name: "You",
              email: "Current User",
              image: null,
              role: "owner",
              joinedAt: new Date().toISOString(),
            },
          ],
          workflows: [],
          connectorCount: 0,
        };

        setOrgs((prev) => [...prev, newOrg]);
        setActiveOrgId(newOrg.id);
        setShowCreateOrg(false);
        setOrgName("");
        setOrgDescription("");
        setNotification({
          type: "success",
          message: `Team organization "${newOrg.name}" created successfully!`,
        });
      } catch (err) {
        setNotification({
          type: "error",
          message: err instanceof Error ? err.message : "Failed to create team.",
        });
      }
    });
  }

  async function handleInviteMember(e: React.FormEvent) {
    e.preventDefault();
    if (!inviteEmail.trim() || !activeOrg) return;
    setNotification(null);

    startTransition(async () => {
      try {
        const res = await fetch(`/api/orgs/${activeOrg.id}/members`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            email: inviteEmail.trim(),
            role: inviteRole,
          }),
        });

        const data = await res.json();
        if (!res.ok) {
          setNotification({ type: "error", message: data.error || "Failed to add member." });
          return;
        }

        setShowInviteMember(false);
        setInviteEmail("");
        setNotification({
          type: "success",
          message: `Invitation sent to ${data.invitation.email} as ${data.invitation.role}. Access begins only after acceptance.`,
        });
      } catch (err) {
        setNotification({
          type: "error",
          message: err instanceof Error ? err.message : "Failed to invite member.",
        });
      }
    });
  }

  async function handleAssignAgent(name: string, skillName: string, description?: string) {
    if (!activeOrg) return;
    setNotification(null);

    startTransition(async () => {
      try {
        const res = await fetch(`/api/orgs/${activeOrg.id}/agents`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name,
            skillName,
            description,
          }),
        });

        const data = await res.json();
        if (!res.ok) {
          setNotification({ type: "error", message: data.error || "Failed to assign agent." });
          return;
        }

        setOrgs((prev) =>
          prev.map((o) =>
            o.id === activeOrg.id
              ? {
                  ...o,
                  memberCount: o.memberCount + 1,
                  members: [...o.members, data.agent],
                }
              : o
          )
        );

        setShowAssignAgent(false);
        setCustomAgentName("");
        setCustomAgentDescription("");
        setNotification({
          type: "success",
          message: `Assigned autonomous agent "${data.agent.name}" to ${activeOrg.name}.`,
        });
      } catch (err) {
        setNotification({
          type: "error",
          message: err instanceof Error ? err.message : "Failed to assign agent.",
        });
      }
    });
  }

  async function handleTransferAgent(e: React.FormEvent) {
    e.preventDefault();
    if (!transferAgent || !transferTargetUserId || !activeOrg) return;
    setNotification(null);

    startTransition(async () => {
      try {
        const res = await fetch(`/api/orgs/${activeOrg.id}/agents/transfer`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            agentMembershipId: transferAgent.id,
            targetUserId: transferTargetUserId,
            notes: transferNotes.trim() || undefined,
          }),
        });

        const data = await res.json();
        if (!res.ok) {
          setNotification({ type: "error", message: data.error || "Failed to transfer agent duties." });
          return;
        }

        setNotification({
          type: "success",
          message: data.message || `Successfully transferred responsibilities to ${data.transferredTo.name}.`,
        });

        setTransferAgent(null);
        setTransferTargetUserId("");
        setTransferNotes("");
      } catch (err) {
        setNotification({
          type: "error",
          message: err instanceof Error ? err.message : "Failed to transfer duties.",
        });
      }
    });
  }

  async function handleRemoveMember(member: OrgMember) {
    if (!activeOrg) return;
    const isAgent = member.role === "agent";
    if (!window.confirm(`Remove ${member.name} from ${activeOrg.name}?`)) return;

    setNotification(null);
    startTransition(async () => {
      try {
        const res = await fetch(`/api/orgs/${activeOrg.id}/members`, {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ memberId: member.id }),
        });

        const data = await res.json();
        if (!res.ok) {
          setNotification({ type: "error", message: data.error || "Failed to remove member." });
          return;
        }

        setOrgs((prev) =>
          prev.map((o) =>
            o.id === activeOrg.id
              ? {
                  ...o,
                  memberCount: Math.max(1, o.memberCount - 1),
                  members: o.members.filter((m) => m.id !== member.id),
                }
              : o
          )
        );

        setNotification({
          type: "success",
          message: `Removed ${member.name} from the organization.`,
        });
      } catch (err) {
        setNotification({
          type: "error",
          message: err instanceof Error ? err.message : "Failed to remove member.",
        });
      }
    });
  }

  return (
    <div className={styles.page}>
      {/* Header */}
      <div className={styles.header}>
        <div className={styles.headerLeft}>
          <div className={styles.iconWrap}>
            <UsersThree size={32} weight="duotone" />
          </div>
          <div>
            <div className={styles.titleRow}>
              <h1>Multi-Agent Workforce</h1>
              <span className={styles.badge}>Team Governance</span>
            </div>
            <p className={styles.subtitle}>
              Deploy autonomous specialist agents for your company, coordinate shared workflows, and smoothly
              transfer responsibilities to human staff when team members join.
            </p>
          </div>
        </div>
        <Link href="/dashboard" className="btn btn--secondary">
          ← Dashboard
        </Link>
      </div>

      {/* Notifications */}
      {notification && (
        <div
          className={`${styles.notification} ${
            notification.type === "success" ? styles.notificationSuccess : styles.notificationError
          }`}
        >
          {notification.type === "success" ? (
            <CheckCircle size={20} weight="fill" />
          ) : (
            <WarningCircle size={20} weight="fill" />
          )}
          <span>{notification.message}</span>
        </div>
      )}

      {/* Org Selector & Controls */}
      <div className={styles.orgBar}>
        <div className={styles.orgTabs}>
          {orgs.map((o) => (
            <button
              key={o.id}
              type="button"
              className={`${styles.orgTab} ${o.id === activeOrg?.id ? styles.orgTabActive : ""}`}
              onClick={() => {
                setActiveOrgId(o.id);
                setShowInviteMember(false);
                setShowAssignAgent(false);
              }}
            >
              <Buildings size={16} weight="duotone" />
              <span>{o.name}</span>
            </button>
          ))}
        </div>

        <button
          type="button"
          className="btn btn--secondary btn--sm"
          onClick={() => setShowCreateOrg(!showCreateOrg)}
        >
          <Plus size={16} weight="bold" />
          <span>New Team</span>
        </button>
      </div>

      {/* Create Org Form Modal/Drawer */}
      {showCreateOrg && (
        <form className={styles.formCard} onSubmit={handleCreateOrg}>
          <h3>Create a New Team Workspace</h3>
          <div className={styles.formGrid}>
            <div className={styles.formField}>
              <label htmlFor="orgName">Team Name *</label>
              <input
                id="orgName"
                type="text"
                className={styles.formInput}
                placeholder="e.g. Acme Research Labs"
                value={orgName}
                onChange={(e) => setOrgName(e.target.value)}
                required
                autoFocus
              />
            </div>
            <div className={styles.formField}>
              <label htmlFor="orgDesc">Mission / Domain Description</label>
              <input
                id="orgDesc"
                type="text"
                className={styles.formInput}
                placeholder="e.g. Healthcare AI governance & grounded triage"
                value={orgDescription}
                onChange={(e) => setOrgDescription(e.target.value)}
              />
            </div>
          </div>
          <div className={styles.formButtons}>
            <button
              type="submit"
              className="btn btn--primary btn--sm"
              disabled={isPending || !orgName.trim()}
            >
              {isPending ? (
                <>
                  <ArrowClockwise size={16} className="spin" />
                  <span>Creating Team...</span>
                </>
              ) : (
                <span>Create Workspace</span>
              )}
            </button>
            <button
              type="button"
              className="btn btn--ghost btn--sm"
              onClick={() => setShowCreateOrg(false)}
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      {activeOrg ? (
        <>
          {/* Org Summary Card */}
          <div className={styles.orgCard}>
            <div className={styles.orgCardHeader}>
              <div>
                <div className={styles.orgNameRow}>
                  <h2>{activeOrg.name}</h2>
                  {activeOrg.verified && (
                    <span className={styles.verifiedBadge} title="Verified Organization">
                      <ShieldCheck size={16} weight="fill" />
                      <span>Verified</span>
                    </span>
                  )}
                  <span className={styles.planBadge}>{activeOrg.plan.toUpperCase()}</span>
                </div>
                {activeOrg.description && (
                  <p className={styles.orgDescription}>{activeOrg.description}</p>
                )}
              </div>
            </div>

            <div className={styles.statsGrid}>
              <div className={styles.statItem}>
                <div className={styles.statValue}>{humanMembers.length}</div>
                <div className={styles.statLabel}>Staff & Members</div>
              </div>
              <div className={styles.statItem}>
                <div className={styles.statValue}>{agentMembers.length}</div>
                <div className={styles.statLabel}>Autonomous Agents</div>
              </div>
              <div className={styles.statItem}>
                <div className={styles.statValue}>{activeOrg.workflows.length}</div>
                <div className={styles.statLabel}>Team Workflows</div>
              </div>
              <div className={styles.statItem}>
                <div className={styles.statValue}>
                  {orgUsage
                    ? `${orgUsage.ordinaryUsed} / ${orgUsage.ordinaryQuota === -1 ? "∞" : orgUsage.ordinaryQuota ?? "—"}`
                    : "—"}
                </div>
                <div className={styles.statLabel}>Daily Ordinary Quota</div>
              </div>
              <div className={styles.statItem}>
                <div className={styles.statValue}>
                  {orgUsage
                    ? `${orgUsage.premiumUsed} / ${orgUsage.premiumQuota === -1 ? "∞" : orgUsage.premiumQuota ?? "—"}`
                    : "—"}
                </div>
                <div className={styles.statLabel}>Daily Premium Quota</div>
              </div>
              <div className={styles.statItem}>
                <div className={styles.statValue} style={{ textTransform: "capitalize" }}>
                  {activeOrg.myRole}
                </div>
                <div className={styles.statLabel}>Your Role</div>
              </div>
            </div>
          </div>

          {/* Autonomous Agents Section */}
          <div className={styles.sectionContainer}>
            <div className={styles.sectionHeader}>
              <div className={styles.sectionTitle}>
                <Robot size={20} weight="bold" />
                <span>Assigned Autonomous Agents</span>
              </div>
              {isOwnerOrAdmin && (
                <button
                  type="button"
                  className="btn btn--primary btn--sm"
                  onClick={() => setShowAssignAgent(!showAssignAgent)}
                  style={{ display: "inline-flex", alignItems: "center", gap: "6px" }}
                >
                  <Plus size={16} weight="bold" />
                  <span>Assign Agent to Company</span>
                </button>
              )}
            </div>

            {/* Assign Agent Panel */}
            {showAssignAgent && (
              <div className={styles.formCard} style={{ border: "1px solid var(--accent-border)" }}>
                <h3>Assign Autonomous Specialist to {activeOrg.name}</h3>
                <p style={{ fontSize: "var(--text-xs)", color: "var(--text-secondary)", marginBottom: "var(--space-4)" }}>
                  Assign AI specialist agents to your company organization. When real employees join your team, you can transfer ownership and workflow execution directly to them.
                </p>

                {/* Agent Presets */}
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", gap: "var(--space-3)", marginBottom: "var(--space-5)" }}>
                  {AGENT_PRESETS.map((p) => (
                    <button
                      key={p.name}
                      type="button"
                      disabled={isPending}
                      onClick={() => void handleAssignAgent(p.name, p.skill, p.description)}
                      style={{
                        padding: "var(--space-4)",
                        background: "var(--surface-1)",
                        border: "1px solid var(--border-subtle)",
                        borderRadius: "var(--radius-lg)",
                        textAlign: "left",
                        cursor: "pointer",
                        display: "flex",
                        flexDirection: "column",
                        gap: "var(--space-2)",
                        transition: "border-color 0.2s ease, transform 0.2s ease",
                      }}
                      onMouseEnter={(e) => {
                        e.currentTarget.style.borderColor = "var(--accent)";
                        e.currentTarget.style.transform = "translateY(-2px)";
                      }}
                      onMouseLeave={(e) => {
                        e.currentTarget.style.borderColor = "var(--border-subtle)";
                        e.currentTarget.style.transform = "translateY(0)";
                      }}
                    >
                      <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                        <Robot size={18} color="var(--accent)" />
                        <strong style={{ fontSize: "var(--text-sm)" }}>{p.name}</strong>
                      </div>
                      <p style={{ fontSize: "var(--text-xs)", color: "var(--text-secondary)", margin: 0, lineHeight: 1.4 }}>
                        {p.description}
                      </p>
                      <span style={{ fontSize: "11px", color: "var(--accent)", marginTop: "auto", fontWeight: 600 }}>
                        + Deploy Preset →
                      </span>
                    </button>
                  ))}
                </div>

                {/* Custom Agent Form */}
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!customAgentName.trim()) return;
                    void handleAssignAgent(customAgentName.trim(), customAgentSkill, customAgentDescription.trim());
                  }}
                  style={{ borderTop: "1px solid var(--border-subtle)", paddingTop: "var(--space-4)" }}
                >
                  <span style={{ fontSize: "var(--text-xs)", fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.08em", color: "var(--text-tertiary)", display: "block", marginBottom: "var(--space-3)" }}>
                    Or Define Custom Agent
                  </span>
                  <div className={styles.formGrid}>
                    <div className={styles.formField}>
                      <label htmlFor="agentName">Agent Designation *</label>
                      <input
                        id="agentName"
                        type="text"
                        className={styles.formInput}
                        placeholder="e.g. FinTech Data Risk Agent"
                        value={customAgentName}
                        onChange={(e) => setCustomAgentName(e.target.value)}
                        required
                      />
                    </div>
                    <div className={styles.formField}>
                      <label htmlFor="agentSkill">Specialist Skill *</label>
                      <input
                        id="agentSkill"
                        type="text"
                        className={styles.formInput}
                        placeholder="e.g. financial_analyst or custom skill"
                        value={customAgentSkill}
                        onChange={(e) => setCustomAgentSkill(e.target.value)}
                        required
                      />
                    </div>
                  </div>
                  <div className={styles.formField} style={{ marginTop: "var(--space-3)" }}>
                    <label htmlFor="agentDesc">Operational Scope</label>
                    <input
                      id="agentDesc"
                      type="text"
                      className={styles.formInput}
                      placeholder="e.g. Audits incoming financial ledger updates and logs decision records"
                      value={customAgentDescription}
                      onChange={(e) => setCustomAgentDescription(e.target.value)}
                    />
                  </div>
                  <div className={styles.formButtons} style={{ marginTop: "var(--space-4)" }}>
                    <button
                      type="submit"
                      className="btn btn--primary btn--sm"
                      disabled={isPending || !customAgentName.trim()}
                    >
                      {isPending ? (
                        <>
                          <ArrowClockwise size={16} className="spin" />
                          <span>Assigning...</span>
                        </>
                      ) : (
                        <span>Assign Custom Agent</span>
                      )}
                    </button>
                    <button
                      type="button"
                      className="btn btn--ghost btn--sm"
                      onClick={() => setShowAssignAgent(false)}
                    >
                      Cancel
                    </button>
                  </div>
                </form>
              </div>
            )}

            {/* Agent Roster Grid */}
            {agentMembers.length > 0 ? (
              <div className={styles.agentsGrid}>
                {agentMembers.map((agent) => (
                  <div key={agent.id} className={styles.agentCard}>
                    <div className={styles.agentCardHeader}>
                      <div className={styles.agentAvatar}>
                        <Robot size={24} weight="duotone" />
                      </div>
                      <div className={styles.agentInfo}>
                        <div className={styles.agentName}>{agent.name}</div>
                        <div className={styles.agentSpecialty}>{agent.email}</div>
                      </div>
                    </div>

                    <div style={{ display: "flex", gap: "var(--space-2)", flexWrap: "wrap" }}>
                      <span className="badge badge--stable" style={{ fontSize: "11px" }}>
                        Autonomous Agent
                      </span>
                      <span className="badge badge--neutral" style={{ fontSize: "11px" }}>
                        Active Status
                      </span>
                    </div>

                    {isOwnerOrAdmin && (
                      <div className={styles.agentActions}>
                        <button
                          type="button"
                          className="btn btn--secondary btn--sm"
                          onClick={() => {
                            setTransferAgent(agent);
                            setTransferTargetUserId(humanMembers[0]?.userId ?? "");
                          }}
                          style={{ display: "inline-flex", alignItems: "center", gap: "6px", fontSize: "var(--text-xs)" }}
                          title="Transfer agent workflows and responsibilities to a staff member"
                        >
                          <UserSwitch size={15} weight="bold" />
                          <span>Transfer to Teammate</span>
                        </button>
                        <button
                          type="button"
                          className="btn btn--ghost btn--sm"
                          onClick={() => handleRemoveMember(agent)}
                          disabled={isPending}
                          title="Remove agent from organization"
                        >
                          <Trash size={15} color="var(--color-danger, #ef4444)" />
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            ) : (
              <div style={{ textAlign: "center", padding: "var(--space-8) var(--space-4)", background: "var(--surface-1)", borderRadius: "var(--radius-xl)", border: "1px dashed var(--border-default)" }}>
                <Robot size={36} weight="duotone" style={{ color: "var(--accent)", marginBottom: "var(--space-2)" }} />
                <h4 style={{ margin: "0 0 var(--space-1)", fontSize: "var(--text-base)" }}>No Autonomous Agents Assigned</h4>
                <p style={{ color: "var(--text-secondary)", fontSize: "var(--text-xs)", margin: "0 0 var(--space-4)", maxWidth: "450px", marginInline: "auto" }}>
                  Assign autonomous AI agents to your team to automate triage, research, and audits. You can hand off their duties to real colleagues at any time.
                </p>
                {isOwnerOrAdmin && (
                  <button
                    type="button"
                    className="btn btn--secondary btn--sm"
                    onClick={() => setShowAssignAgent(true)}
                  >
                    <Plus size={16} weight="bold" />
                    <span>Assign First Agent</span>
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Team Members Roster */}
          <div className={styles.sectionContainer}>
            <div className={styles.sectionHeader}>
              <div className={styles.sectionTitle}>
                <UsersThree size={20} weight="bold" />
                <span>Team Roster & Specialists</span>
              </div>
              {isOwnerOrAdmin && (
                <button
                  type="button"
                  className="btn btn--secondary btn--sm"
                  onClick={() => setShowInviteMember(!showInviteMember)}
                >
                  <UserPlus size={16} weight="bold" />
                  <span>Invite Teammate</span>
                </button>
              )}
            </div>

            {/* Inline Invite Form */}
            {showInviteMember && (
              <form className={styles.formCard} onSubmit={handleInviteMember}>
                <h3>Invite Colleague to {activeOrg.name}</h3>
                <div className={styles.formGrid}>
                  <div className={styles.formField}>
                    <label htmlFor="memberEmail">Email Address *</label>
                    <input
                      id="memberEmail"
                      type="email"
                      className={styles.formInput}
                      placeholder="colleague@company.com"
                      value={inviteEmail}
                      onChange={(e) => setInviteEmail(e.target.value)}
                      required
                      autoFocus
                    />
                  </div>
                  <div className={styles.formField}>
                    <label htmlFor="memberRole">Role *</label>
                    <select
                      id="memberRole"
                      className={styles.formInput}
                      value={inviteRole}
                      onChange={(e) => setInviteRole(e.target.value as "member" | "admin")}
                    >
                      <option value="member">Member (Can run workflows and skills)</option>
                      <option value="admin">Admin (Can manage team members & credentials)</option>
                    </select>
                  </div>
                </div>
                <div className={styles.formButtons}>
                  <button
                    type="submit"
                    className="btn btn--primary btn--sm"
                    disabled={isPending || !inviteEmail.trim()}
                  >
                    {isPending ? (
                      <>
                        <ArrowClockwise size={16} className="spin" />
                        <span>Inviting...</span>
                      </>
                    ) : (
                      <span>Add Teammate</span>
                    )}
                  </button>
                  <button
                    type="button"
                    className="btn btn--ghost btn--sm"
                    onClick={() => setShowInviteMember(false)}
                  >
                    Cancel
                  </button>
                </div>
              </form>
            )}

            <div className={styles.tableWrap}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th scope="col">Member</th>
                    <th scope="col">Role</th>
                    <th scope="col">Joined</th>
                    {isOwnerOrAdmin && <th scope="col" style={{ textAlign: "right" }}>Actions</th>}
                  </tr>
                </thead>
                <tbody>
                  {humanMembers.map((mem) => {
                    const isMe = mem.userId === currentUserId;
                    const initial = (mem.name || mem.email)[0]?.toUpperCase() || "U";

                    return (
                      <tr key={mem.id}>
                        <td>
                          <div className={styles.memberUserCell}>
                            <div className={styles.avatarCircle}>{initial}</div>
                            <div>
                              <div className={styles.userName}>
                                {mem.name} {isMe && "(You)"}
                              </div>
                              <div className={styles.userEmail}>{mem.email}</div>
                            </div>
                          </div>
                        </td>
                        <td>
                          <span
                            className={`${styles.rolePill} ${
                              mem.role === "owner"
                                ? styles.roleOwner
                                : mem.role === "admin"
                                ? styles.roleAdmin
                                : styles.roleMember
                            }`}
                          >
                            {mem.role}
                          </span>
                        </td>
                        <td style={{ color: "var(--text-secondary)", fontSize: "var(--text-xs)" }}>
                          {mem.joinedAt
                            ? new Date(mem.joinedAt).toLocaleDateString()
                            : "Pending"}
                        </td>
                        {isOwnerOrAdmin && (
                          <td style={{ textAlign: "right" }}>
                            {!isMe && mem.role !== "owner" && (
                              <button
                                type="button"
                                className="btn btn--ghost btn--sm"
                                onClick={() => handleRemoveMember(mem)}
                                disabled={isPending}
                                title="Remove from organization"
                              >
                                <Trash size={16} color="var(--color-danger, #ef4444)" />
                              </button>
                            )}
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Shared Workforce Assets */}
          <div className={styles.sectionContainer}>
            <div className={styles.sectionHeader}>
              <div className={styles.sectionTitle}>
                <Robot size={20} weight="bold" />
                <span>Shared Team Workflows & Automations</span>
              </div>
              <Link href="/dashboard/workflows" className="btn btn--ghost btn--sm">
                <span>View All Workflows →</span>
              </Link>
            </div>

            {activeOrg.workflows.length > 0 ? (
              <div className={styles.tableWrap}>
                <table className={styles.table}>
                  <thead>
                    <tr>
                      <th scope="col">Workflow</th>
                      <th scope="col">Trigger</th>
                      <th scope="col">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {activeOrg.workflows.map((wf) => (
                      <tr key={wf.id}>
                        <td style={{ fontWeight: 500 }}>{wf.name}</td>
                        <td style={{ color: "var(--text-secondary)", fontSize: "var(--text-xs)" }}>
                          {wf.triggerType}
                        </td>
                        <td>
                          <span className={styles.badge}>{wf.status}</span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div style={{ textAlign: "center", padding: "var(--space-8) var(--space-4)", color: "var(--text-secondary)" }}>
                <Robot size={32} weight="duotone" style={{ marginBottom: "var(--space-2)", color: "var(--accent)" }} />
                <p style={{ margin: 0, fontSize: "var(--text-sm)" }}>
                  No team workflows configured yet. Workflows created in this workspace will be accessible to all members.
                </p>
              </div>
            )}
          </div>
        </>
      ) : (
        /* Zero State when user has no teams */
        <div className={styles.zeroState}>
          <div className={styles.zeroStateIcon}>
            <Buildings size={48} weight="duotone" />
          </div>
          <h2>Create Your First Autonomous Team</h2>
          <p>
            Deploy multi-agent teams with shared credentials, pooled rate limits, and collaborative workflow execution.
          </p>
          <button
            type="button"
            className="btn btn--primary"
            onClick={() => setShowCreateOrg(true)}
          >
            <Plus size={18} weight="bold" />
            <span>Create Team Organization</span>
          </button>
        </div>
      )}

      {/* Transfer to Staff Modal */}
      {transferAgent && (
        <div className={styles.modalBackdrop}>
          <div className={styles.modalCard}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
              <div style={{ display: "flex", alignItems: "center", gap: "var(--space-3)" }}>
                <UserSwitch size={28} color="var(--accent)" weight="duotone" />
                <div>
                  <h3 style={{ margin: 0, fontSize: "var(--text-lg)" }}>
                    Transfer {transferAgent.name}
                  </h3>
                  <p style={{ margin: 0, fontSize: "var(--text-xs)", color: "var(--text-secondary)" }}>
                    Hand off automated responsibilities to incoming team member
                  </p>
                </div>
              </div>
              <button
                type="button"
                className="btn btn--ghost btn--sm"
                onClick={() => setTransferAgent(null)}
              >
                <X size={18} />
              </button>
            </div>

            <div
              style={{
                padding: "var(--space-4)",
                borderRadius: "var(--radius-lg)",
                background: "var(--surface-1)",
                border: "1px solid var(--border-subtle)",
                fontSize: "var(--text-xs)",
                color: "var(--text-secondary)",
                lineHeight: 1.5,
              }}
            >
              When new team members join your company, you can smoothly reassign all workflows, active automation jobs, and operational duties from this autonomous agent directly to them.
            </div>

            <form onSubmit={handleTransferAgent} style={{ display: "flex", flexDirection: "column", gap: "var(--space-4)" }}>
              <div>
                <label style={{ display: "block", fontSize: "var(--text-xs)", fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.08em", color: "var(--text-secondary)", marginBottom: "var(--space-2)" }}>
                  Transfer Responsibilities To *
                </label>
                <select
                  className={styles.formInput}
                  value={transferTargetUserId}
                  onChange={(e) => setTransferTargetUserId(e.target.value)}
                  required
                >
                  {humanMembers.map((mem) => (
                    <option key={mem.userId} value={mem.userId}>
                      {mem.name} ({mem.email}) — {mem.role}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label style={{ display: "block", fontSize: "var(--text-xs)", fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.08em", color: "var(--text-secondary)", marginBottom: "var(--space-2)" }}>
                  Handover Notes & Context (Optional)
                </label>
                <textarea
                  rows={3}
                  className={styles.formInput}
                  placeholder="e.g. Taking over weekly research sweeps and PR review triage..."
                  value={transferNotes}
                  onChange={(e) => setTransferNotes(e.target.value)}
                  style={{ resize: "vertical" }}
                />
              </div>

              <div style={{ display: "flex", justifyContent: "flex-end", gap: "var(--space-3)", marginTop: "var(--space-2)" }}>
                <button
                  type="button"
                  className="btn btn--ghost btn--sm"
                  onClick={() => setTransferAgent(null)}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="btn btn--primary btn--sm"
                  disabled={isPending || !transferTargetUserId}
                  style={{ display: "inline-flex", alignItems: "center", gap: "6px" }}
                >
                  {isPending ? (
                    <>
                      <ArrowClockwise size={16} className="spin" />
                      <span>Transferring...</span>
                    </>
                  ) : (
                    <>
                      <Check size={16} weight="bold" />
                      <span>Confirm & Hand Off</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
