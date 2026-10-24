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
import { AGENT_EXECUTION_MAX_INPUT_CHARACTERS } from "@/lib/agent-execution-policy";
import {
  canPauseAgentExecution,
  canResumeAgentExecution,
  canTerminateAgentExecution,
  isAgentExecutionPollable,
  isAgentExecutionManualRetryBlocked,
} from "@/lib/agent-execution-lifecycle";
import { readAgentResponseCheckpoint } from "@/lib/agent-execution-checkpoint";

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

interface WorkforceAgent {
  id: string;
  name: string;
  description: string | null;
  skillName: string;
  status: "active" | "archived";
  createdAt: string;
  executionCount: number;
  lastExecutionStatus: string | null;
  lastExecutionAt: string | null;
}

interface WorkforceExecution {
  id: string;
  status: string;
  pausedReason: string | null;
  input: unknown;
  output: unknown;
  logs: unknown;
  metadata: unknown;
  startedAt: string;
  completedAt: string | null;
}

interface OrganizationAuditEvent {
  id: string;
  action: string;
  targetType: string;
  targetId: string;
  details: unknown;
  actor: string;
  createdAt: string;
}

interface ExecutableSkillOption {
  skillName: string;
  displayName: string;
  domain: string;
  tier: number;
  accessLevel: string;
  description: string;
}

export function Workforce({
  initialOrgs,
  initialOrgsAvailable,
  currentUserId,
  invitationToken,
  initialUsage,
}: {
  initialOrgs: OrganizationData[];
  initialOrgsAvailable: boolean;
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
  const agentRosterQuery = useQuery({
    queryKey: ["organization-agent-seats", currentUserId, activeOrgId || "none"],
    enabled: Boolean(activeOrgId),
    queryFn: async (): Promise<{ agents: WorkforceAgent[]; legacyAgentMembershipCount: number; skills: ExecutableSkillOption[] }> => {
      const response = await fetch(`/api/orgs/${encodeURIComponent(activeOrgId)}/agents`, { cache: "no-store" });
      const payload = await response.json().catch(() => null) as { error?: string; agents?: WorkforceAgent[]; legacyAgentMembershipCount?: number; skills?: ExecutableSkillOption[] } | null;
      if (!response.ok) throw new Error(payload?.error ?? `Agent roster request failed with status ${response.status}`);
      if (!payload || !Array.isArray(payload.agents) || !Array.isArray(payload.skills)) throw new Error("Agent roster response is incomplete.");
      return { agents: payload.agents, skills: payload.skills, legacyAgentMembershipCount: payload.legacyAgentMembershipCount ?? 0 };
    },
    staleTime: 30_000,
    refetchInterval: (query) => query.state.data?.agents.some((agent) => isAgentExecutionPollable(agent.lastExecutionStatus)) ? 3_000 : false,
  });
  const organizationAuditQuery = useQuery({
    queryKey: ["organization-audit-events", currentUserId, activeOrgId || "none"],
    enabled: Boolean(activeOrgId),
    queryFn: async (): Promise<OrganizationAuditEvent[]> => {
      const response = await fetch(`/api/orgs/${encodeURIComponent(activeOrgId)}/audit-events`, { cache: "no-store" });
      const payload = await response.json().catch(() => null) as { error?: string; events?: OrganizationAuditEvent[] } | null;
      if (!response.ok) throw new Error(payload?.error ?? `Organization audit history request failed with status ${response.status}`);
      if (!payload || !Array.isArray(payload.events)) throw new Error("Organization audit history response is incomplete.");
      return payload.events;
    },
    staleTime: 30_000,
  });
  const [showCreateOrg, setShowCreateOrg] = useState(false);
  const [showInviteMember, setShowInviteMember] = useState(false);
  const [showAssignAgent, setShowAssignAgent] = useState(false);

  // Transfer modal state
  const [transferAgent, setTransferAgent] = useState<OrgMember | null>(null);
  const [transferTargetUserId, setTransferTargetUserId] = useState<string>("");
  const [transferNotes, setTransferNotes] = useState("");

  // Agent form state
  const [customAgentName, setCustomAgentName] = useState("");
  const [customAgentSkill, setCustomAgentSkill] = useState("");
  const [customAgentDescription, setCustomAgentDescription] = useState("");
  const [agentTasks, setAgentTasks] = useState<Record<string, string>>({});
  const [externalProcessingConsent, setExternalProcessingConsent] = useState<Record<string, boolean>>({});
  const [expandedAgentId, setExpandedAgentId] = useState<string | null>(null);
  const [confirmTerminateExecutionId, setConfirmTerminateExecutionId] = useState<string | null>(null);
  const [pendingExecutionControlId, setPendingExecutionControlId] = useState<string | null>(null);
  const agentHistoryQuery = useQuery({
    queryKey: ["organization-agent-executions", currentUserId, activeOrgId || "none", expandedAgentId || "none"],
    enabled: Boolean(activeOrgId && expandedAgentId),
    queryFn: async (): Promise<WorkforceExecution[]> => {
      const response = await fetch(`/api/orgs/${encodeURIComponent(activeOrgId)}/agents/${encodeURIComponent(expandedAgentId!)}/executions`, { cache: "no-store" });
      const payload = await response.json().catch(() => null) as { error?: string; executions?: WorkforceExecution[] } | null;
      if (!response.ok) throw new Error(payload?.error ?? `Execution history request failed with status ${response.status}`);
      if (!payload || !Array.isArray(payload.executions)) throw new Error("Execution history response is incomplete.");
      return payload.executions;
    },
    refetchInterval: (query) => query.state.data?.some((execution) => isAgentExecutionPollable(execution.status)) ? 3_000 : false,
  });

  // Forms
  const [orgName, setOrgName] = useState("");
  const [orgDescription, setOrgDescription] = useState("");
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteRole, setInviteRole] = useState<"member" | "admin">("member");

  const [notification, setNotification] = useState<{ type: "success" | "error"; message: string } | null>(null);
  const [isPending, startTransition] = useTransition();

  useEffect(() => {
    setOrgs(initialOrgs);
    setActiveOrgId((current) => initialOrgs.some((org) => org.id === current) ? current : initialOrgs[0]?.id ?? "");
  }, [initialOrgs]);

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

  useEffect(() => {
    const skills = agentRosterQuery.data?.skills ?? [];
    if (skills.length && !skills.some((skill) => skill.skillName === customAgentSkill)) {
      setCustomAgentSkill(skills[0].skillName);
    }
  }, [agentRosterQuery.data?.skills, customAgentSkill]);

  const activeOrg = orgs.find((o) => o.id === activeOrgId) || orgs[0] || null;
  const isOwnerOrAdmin = activeOrg?.myRole === "owner" || activeOrg?.myRole === "admin";

  const humanMembers = activeOrg ? activeOrg.members.filter((m) => m.role !== "agent") : [];
  const legacyAgentMembers = activeOrg ? activeOrg.members.filter((m) => m.role === "agent") : [];
  const agents = agentRosterQuery.data?.agents ?? [];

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

        setShowCreateOrg(false);
        setOrgName("");
        setOrgDescription("");
        router.refresh();
        setNotification({
          type: "success",
          message: `Team organization "${data.org.name}" was created. Refreshing the persisted organization roster…`,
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

        await agentRosterQuery.refetch();

        setShowAssignAgent(false);
        setCustomAgentName("");
        setCustomAgentDescription("");
        setNotification({
          type: "success",
          message: `Created agent seat "${data.agent.name}" for ${activeOrg.name}. It will appear as active only after its persisted status is confirmed.`,
        });
      } catch (err) {
        setNotification({
          type: "error",
          message: err instanceof Error ? err.message : "Failed to assign agent.",
        });
      }
    });
  }

  async function handleStartAgent(agent: WorkforceAgent) {
    if (!activeOrg) return;
    const task = agentTasks[agent.id]?.trim();
    if (!task) {
      setNotification({ type: "error", message: "Enter a task before queueing an agent run." });
      return;
    }
    setNotification(null);
    startTransition(async () => {
      try {
        const response = await fetch(`/api/orgs/${encodeURIComponent(activeOrg.id)}/agents/${encodeURIComponent(agent.id)}/executions`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ task, confirmExternalProcessing: externalProcessingConsent[agent.id] === true }),
        });
        const payload = await response.json().catch(() => null) as { error?: string; executionId?: string; status?: string } | null;
        if (!response.ok || !payload?.executionId) {
          setNotification({ type: "error", message: payload?.error ?? "The agent run was not queued." });
          return;
        }
        setAgentTasks((previous) => ({ ...previous, [agent.id]: "" }));
        setExternalProcessingConsent((previous) => ({ ...previous, [agent.id]: false }));
        await agentRosterQuery.refetch();
        setNotification({ type: "success", message: `Run ${payload.executionId} was queued with status ${payload.status}. Worker completion is not yet confirmed.` });
      } catch (error) {
        setNotification({ type: "error", message: error instanceof Error ? error.message : "The agent run was not queued." });
      }
    });
  }

  async function handleExecutionControl(execution: WorkforceExecution, action: "pause" | "resume" | "terminate") {
    if (!activeOrg || !expandedAgentId) return;
    setNotification(null);
    setPendingExecutionControlId(execution.id);
    startTransition(async () => {
      try {
        const response = await fetch(`/api/orgs/${encodeURIComponent(activeOrg.id)}/agents/${encodeURIComponent(expandedAgentId)}/executions/${encodeURIComponent(execution.id)}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action }),
        });
        const payload = await response.json().catch(() => null) as {
          error?: string;
          status?: string;
          message?: string;
          actionOutcome?: "applied" | "rejected" | "unknown" | "not_applied";
          auditOutcomeRecorded?: boolean;
          auditWarning?: string;
        } | null;
        if (payload?.actionOutcome === "unknown") {
          payload.error = "Action outcome is unknown. Refresh execution status before retrying. " +
            (payload.error ?? "Execution control is temporarily unavailable.");
        }
        if (!response.ok || !payload?.status) {
          const auditNotice = payload?.auditOutcomeRecorded === false
            ? " The request is recorded, but its outcome could not be written to the organization audit history."
            : "";
          setNotification({ type: "error", message: `${payload?.error ?? "Execution control was not applied."}${auditNotice}` });
          return;
        }
        setConfirmTerminateExecutionId(null);
        const [historyRefresh, rosterRefresh] = await Promise.all([agentHistoryQuery.refetch(), agentRosterQuery.refetch()]);
        if (payload.auditOutcomeRecorded === false) {
          setNotification({
            type: "error",
            message: `${payload.auditWarning ?? "Execution control was applied, but its audit outcome was not recorded."} Refresh the status before acting again.`,
          });
        } else if (historyRefresh.isError || rosterRefresh.isError) {
          setNotification({ type: "error", message: `Request accepted with status ${payload.status}, but dashboard data could not be refreshed. Refresh workforce data before acting again.` });
        } else {
          setNotification({ type: "success", message: payload.message ?? `Execution status is ${payload.status}.` });
        }
      } catch (error) {
        setNotification({ type: "error", message: error instanceof Error ? error.message : "Execution control was not applied." });
      } finally {
        setPendingExecutionControlId(null);
      }
    });
  }

  async function handleSetAgentStatus(agent: WorkforceAgent, status: "active" | "archived") {
    if (!activeOrg) return;
    setNotification(null);
    startTransition(async () => {
      try {
        const response = await fetch(`/api/orgs/${encodeURIComponent(activeOrg.id)}/agents/${encodeURIComponent(agent.id)}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ status }),
        });
        const payload = await response.json().catch(() => null) as { error?: string } | null;
        if (!response.ok) {
          setNotification({ type: "error", message: payload?.error ?? "Agent seat status was not changed." });
          return;
        }
        await agentRosterQuery.refetch();
        setNotification({ type: "success", message: status === "archived" ? "Agent seat archived. Execution history has been preserved." : "Agent seat restored." });
      } catch (error) {
        setNotification({ type: "error", message: error instanceof Error ? error.message : "Agent seat status was not changed." });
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
        await organizationAuditQuery.refetch();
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
              Configure verified-skill agent seats, review recorded runs, and manage human organization membership.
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
                setExpandedAgentId(null);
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
                <div className={styles.statValue}>{agentRosterQuery.isLoading ? "…" : agentRosterQuery.isError ? "—" : agents.filter((agent) => agent.status === "active").length}</div>
                <div className={styles.statLabel}>Active Agent Seats</div>
              </div>
              <div className={styles.statItem}>
                <div className={styles.statValue}>{activeOrg.workflows.length}</div>
                <div className={styles.statLabel}>Team Workflows</div>
              </div>
              <div className={styles.statItem}>
                <div className={styles.statValue}>
                  {orgUsage
                    ? `${orgUsage.ordinaryUsed} / ${orgUsage.ordinaryQuota === -1 ? "∞" : orgUsage.ordinaryQuota ?? "—"}`
                    : orgUsageQuery.isError ? "Unavailable" : "—"}
                </div>
                <div className={styles.statLabel}>Daily Ordinary Quota</div>
              </div>
              <div className={styles.statItem}>
                <div className={styles.statValue}>
                  {orgUsage
                    ? `${orgUsage.premiumUsed} / ${orgUsage.premiumQuota === -1 ? "∞" : orgUsage.premiumQuota ?? "—"}`
                    : orgUsageQuery.isError ? "Unavailable" : "—"}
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
                <span>Agent Seats</span>
              </div>
              {isOwnerOrAdmin && (
                <button
                  type="button"
                  className="btn btn--primary btn--sm"
                  onClick={() => setShowAssignAgent(!showAssignAgent)}
                  style={{ display: "inline-flex", alignItems: "center", gap: "6px" }}
                >
                  <Plus size={16} weight="bold" />
                  <span>Create Agent Seat</span>
                </button>
              )}
            </div>

            {/* Assign Agent Panel */}
            {showAssignAgent && (
              <div className={styles.formCard} style={{ border: "1px solid var(--accent-border)" }}>
                <h3>Create an Agent Seat for {activeOrg.name}</h3>
                <p style={{ fontSize: "var(--text-xs)", color: "var(--text-secondary)", marginBottom: "var(--space-4)" }}>
                  Each seat uses a verified registry skill. A run makes one model call using that skill; it does not independently browse the web or execute a multi-step workflow. Provider and plan limits are checked when you start a run.
                </p>

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!customAgentName.trim()) return;
                    void handleAssignAgent(customAgentName.trim(), customAgentSkill, customAgentDescription.trim());
                  }}
                  style={{ borderTop: "1px solid var(--border-subtle)", paddingTop: "var(--space-4)" }}
                >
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
                      <label htmlFor="agentSkill">Verified Registry Skill *</label>
                      <select
                        id="agentSkill"
                        className={styles.formInput}
                        value={customAgentSkill}
                        onChange={(e) => setCustomAgentSkill(e.target.value)}
                        required
                        disabled={agentRosterQuery.isLoading || !agentRosterQuery.data?.skills.length}
                      >
                        <option value="" disabled>{agentRosterQuery.isLoading ? "Loading registry skills…" : "Select a manifest-checked registry skill"}</option>
                        {agentRosterQuery.data?.skills.map((skill) => (
                          <option key={skill.skillName} value={skill.skillName}>
                            {skill.displayName} · Tier {skill.tier} · {skill.accessLevel}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                  {agentRosterQuery.isError && <p role="alert">Registry skills are unavailable. Retry the agent roster before assigning a seat.</p>}
                  {agentRosterQuery.data?.skills.length === 0 && <p role="status">No verified executable registry skills are available right now.</p>}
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
                      disabled={isPending || !customAgentName.trim() || !customAgentSkill || agentRosterQuery.isError}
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
            {agentRosterQuery.isLoading ? (
              <p role="status" style={{ padding: "var(--space-4)", color: "var(--text-secondary)" }}>Loading agent seats…</p>
            ) : agentRosterQuery.isError ? (
              <div role="alert" style={{ padding: "var(--space-4)", border: "1px solid var(--color-danger, #ef4444)", borderRadius: "var(--radius-lg)" }}>
                <p>Agent seat data is unavailable. No roster or empty state is being inferred.</p>
                <button type="button" className="btn btn--secondary btn--sm" onClick={() => void agentRosterQuery.refetch()}>Retry</button>
              </div>
            ) : agents.length > 0 ? (
              <div className={styles.agentsGrid}>
                {agents.map((agent) => (
                  <div key={agent.id} className={styles.agentCard}>
                    <div className={styles.agentCardHeader}>
                      <div className={styles.agentAvatar}>
                        <Robot size={24} weight="duotone" />
                      </div>
                      <div className={styles.agentInfo}>
                        <div className={styles.agentName}>{agent.name}</div>
                        <div className={styles.agentSpecialty}>{agent.skillName}</div>
                      </div>
                    </div>

                    <div style={{ display: "flex", gap: "var(--space-2)", flexWrap: "wrap" }}>
                      <span className="badge badge--neutral" style={{ fontSize: "11px" }}>
                        Seat {agent.status}
                      </span>
                      <span className="badge badge--neutral" style={{ fontSize: "11px" }}>
                        {agent.executionCount} recorded run{agent.executionCount === 1 ? "" : "s"}
                      </span>
                    </div>

                    <p style={{ margin: 0, fontSize: "var(--text-xs)", color: "var(--text-secondary)" }}>
                      Last run: {agent.lastExecutionStatus ? `${agent.lastExecutionStatus}${agent.lastExecutionAt ? ` · ${new Date(agent.lastExecutionAt).toLocaleString()}` : ""}` : "none recorded"}
                    </p>

                    {agent.status === "active" && (
                      <div style={{ display: "grid", gap: "var(--space-2)" }}>
                        <label htmlFor={`agent-task-${agent.id}`}>Task for next run</label>
                        <textarea
                          id={`agent-task-${agent.id}`}
                          className={styles.formInput}
                          rows={3}
                          maxLength={AGENT_EXECUTION_MAX_INPUT_CHARACTERS}
                          value={agentTasks[agent.id] ?? ""}
                          onChange={(event) => setAgentTasks((previous) => ({ ...previous, [agent.id]: event.target.value }))}
                          placeholder="Describe the single task for this skill run."
                        />
                        <label style={{ display: "flex", alignItems: "flex-start", gap: "var(--space-2)", fontSize: "var(--text-xs)" }}>
                          <input
                            type="checkbox"
                            checked={externalProcessingConsent[agent.id] === true}
                            onChange={(event) => setExternalProcessingConsent((previous) => ({ ...previous, [agent.id]: event.target.checked }))}
                          />
                          <span>I authorize sending this task and the assigned skill instructions to Anthropic’s hosted API. I will not include confidential or restricted data.</span>
                        </label>
                        <div style={{ display: "flex", gap: "var(--space-2)", flexWrap: "wrap" }}>
                          <button type="button" className="btn btn--primary btn--sm" onClick={() => void handleStartAgent(agent)} disabled={isPending || !agentTasks[agent.id]?.trim() || !externalProcessingConsent[agent.id] || isAgentExecutionPollable(agent.lastExecutionStatus)}>
                            {isPending ? "Queueing…" : "Queue skill run"}
                          </button>
                          <button type="button" className="btn btn--secondary btn--sm" onClick={() => setExpandedAgentId(expandedAgentId === agent.id ? null : agent.id)}>
                            {expandedAgentId === agent.id ? "Hide run history" : "View run history"}
                          </button>
                        </div>
                      </div>
                    )}

                    {agent.status === "archived" && expandedAgentId !== agent.id && (
                      <button type="button" className="btn btn--secondary btn--sm" onClick={() => setExpandedAgentId(agent.id)}>View preserved run history</button>
                    )}

                    {expandedAgentId === agent.id && (
                      <div style={{ display: "grid", gap: "var(--space-2)", borderTop: "1px solid var(--border-subtle)", paddingTop: "var(--space-3)" }}>
                        <strong>Recorded executions</strong>
                        {agentHistoryQuery.isLoading ? <p role="status">Loading run history…</p> : agentHistoryQuery.isError ? (
                          <div role="alert"><p>Run history could not be loaded.</p><button type="button" className="btn btn--secondary btn--sm" onClick={() => void agentHistoryQuery.refetch()}>Retry</button></div>
                        ) : agentHistoryQuery.data?.length ? agentHistoryQuery.data.map((execution) => (
                          <details key={execution.id}>
                            <summary>{execution.status === "pausing" ? "Pause requested; waiting for the current provider call" : execution.status === "terminating" ? "Termination requested; waiting for the current provider call" : execution.status} · {new Date(execution.startedAt).toLocaleString()}</summary>
                            {execution.pausedReason ? <p>{execution.pausedReason}</p> : null}
                            {isOwnerOrAdmin && (canPauseAgentExecution(execution.status) || canResumeAgentExecution(execution.status) || canTerminateAgentExecution(execution.status)) ? (
                              <div style={{ display: "flex", gap: "var(--space-2)", flexWrap: "wrap", alignItems: "center" }}>
                                {canPauseAgentExecution(execution.status) ? (
                                  <button type="button" className="btn btn--secondary btn--sm" onClick={() => void handleExecutionControl(execution, "pause")} disabled={isPending}>
                                    Request pause
                                  </button>
                                ) : null}
                                {canResumeAgentExecution(execution.status) ? (() => {
                                  const checkpoint = readAgentResponseCheckpoint(execution.metadata, execution.output);
                                  const retryBlocked = isAgentExecutionManualRetryBlocked(execution.metadata) || checkpoint.kind === "invalid";
                                  return (
                                    <>
                                      <button
                                        type="button"
                                        className="btn btn--secondary btn--sm"
                                        onClick={() => void handleExecutionControl(execution, "resume")}
                                        disabled={isPending || retryBlocked}
                                      >
                                        {checkpoint.kind === "valid" ? "Resume saved response" : "Restart from original input"}
                                      </button>
                                      {retryBlocked ? <span role="status">Resume is blocked because this execution has an unverified response checkpoint. Review it and start a new run.</span> : null}
                                    </>
                                  );
                                })() : null}
                                {canTerminateAgentExecution(execution.status) ? confirmTerminateExecutionId === execution.id ? (
                                  <>
                                    <span role="alert">{execution.status === "running" || execution.status === "pausing" ? "The worker aborts an active provider request after it observes termination. Provider work already processed may still be billed." : "This execution cannot be resumed after termination."}</span>
                                  <button type="button" className="btn btn--secondary btn--sm" onClick={() => void handleExecutionControl(execution, "terminate")} disabled={isPending}>
                                      Confirm termination
                                    </button>
                                    <button type="button" className="btn btn--ghost btn--sm" onClick={() => setConfirmTerminateExecutionId(null)} disabled={isPending}>
                                      Keep execution
                                    </button>
                                  </>
                                ) : (
                                  <button type="button" className="btn btn--ghost btn--sm" onClick={() => setConfirmTerminateExecutionId(execution.id)} disabled={isPending}>
                                    Terminate
                                  </button>
                                ) : null}
                              </div>
                            ) : null}
                            {pendingExecutionControlId === execution.id ? <p role="status">Updating execution status…</p> : null}
                            <pre style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere", maxHeight: 280, overflow: "auto" }}>{JSON.stringify({ input: execution.input, output: execution.output, logs: execution.logs }, null, 2)}</pre>
                          </details>
                        )) : <p>No executions are recorded for this seat.</p>}
                      </div>
                    )}

                    {isOwnerOrAdmin && (
                      <div className={styles.agentActions}>
                        <button
                          type="button"
                          className="btn btn--ghost btn--sm"
                          onClick={() => void handleSetAgentStatus(agent, agent.status === "active" ? "archived" : "active")}
                          disabled={isPending}
                          title={agent.status === "active" ? "Archive seat and preserve execution history" : "Restore seat"}
                        >
                          {agent.status === "active" ? "Archive seat" : "Restore seat"}
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            ) : (
              <div style={{ textAlign: "center", padding: "var(--space-8) var(--space-4)", background: "var(--surface-1)", borderRadius: "var(--radius-xl)", border: "1px dashed var(--border-default)" }}>
                <Robot size={36} weight="duotone" style={{ color: "var(--accent)", marginBottom: "var(--space-2)" }} />
                <h4 style={{ margin: "0 0 var(--space-1)", fontSize: "var(--text-base)" }}>No Agent Seats Found</h4>
                <p style={{ color: "var(--text-secondary)", fontSize: "var(--text-xs)", margin: "0 0 var(--space-4)", maxWidth: "450px", marginInline: "auto" }}>
                  Create a seat that binds a team designation to a verified registry skill. Runs are queued individually and recorded for review.
                </p>
                {isOwnerOrAdmin && (
                  <button
                    type="button"
                    className="btn btn--secondary btn--sm"
                    onClick={() => setShowAssignAgent(true)}
                  >
                    <Plus size={16} weight="bold" />
                    <span>Create First Seat</span>
                  </button>
                )}
              </div>
            )}

            {agentRosterQuery.data?.legacyAgentMembershipCount ? (
              <div role="status" style={{ marginTop: "var(--space-4)", padding: "var(--space-3)", border: "1px solid var(--border-subtle)", borderRadius: "var(--radius-lg)" }}>
                <strong>{agentRosterQuery.data.legacyAgentMembershipCount} legacy agent membership record(s)</strong>
                <p style={{ margin: "var(--space-1) 0 0", fontSize: "var(--text-xs)", color: "var(--text-secondary)" }}>
                  These preserved organization memberships are not executable agent seats and are excluded from the roster above. Use the legacy controls below to transfer or remove membership records.
                </p>
              </div>
            ) : null}

            {legacyAgentMembers.length > 0 && (
              <div style={{ marginTop: "var(--space-3)" }}>
                <h4>Legacy agent membership records</h4>
                {legacyAgentMembers.map((member) => (
                  <div key={member.id} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "var(--space-3)", padding: "var(--space-2) 0", borderBottom: "1px solid var(--border-subtle)" }}>
                    <span>{member.name} · {member.email} · legacy membership</span>
                    {isOwnerOrAdmin && <span style={{ display: "flex", gap: "var(--space-2)" }}>
                      <button type="button" className="btn btn--secondary btn--sm" onClick={() => { setTransferAgent(member); setTransferTargetUserId(humanMembers[0]?.userId ?? ""); }} disabled={!humanMembers.length}>Transfer legacy duties</button>
                      <button type="button" className="btn btn--ghost btn--sm" onClick={() => void handleRemoveMember(member)} disabled={isPending}>Remove legacy membership</button>
                    </span>}
                  </div>
                ))}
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

          {/* Organization audit history */}
          <div className={styles.sectionContainer}>
            <div className={styles.sectionHeader}>
              <div className={styles.sectionTitle}><ShieldCheck size={20} weight="bold" /><span>Organization Audit History</span></div>
              <button type="button" className="btn btn--ghost btn--sm" onClick={() => void organizationAuditQuery.refetch()} disabled={organizationAuditQuery.isFetching}>Refresh</button>
            </div>
            {organizationAuditQuery.isLoading ? <p role="status">Loading organization audit history…</p> : organizationAuditQuery.isError ? (
              <div role="alert"><p>Audit history is unavailable. No empty audit state is inferred.</p><button type="button" className="btn btn--secondary btn--sm" onClick={() => void organizationAuditQuery.refetch()}>Retry</button></div>
            ) : organizationAuditQuery.data?.length ? (
              <div className={styles.tableWrap}><table className={styles.table}>
                <thead><tr><th scope="col">Action</th><th scope="col">Actor</th><th scope="col">Time</th><th scope="col">Recorded details</th></tr></thead>
                <tbody>{organizationAuditQuery.data.map((event) => (
                  <tr key={event.id}>
                    <td>{event.action.replaceAll("_", " ")}</td>
                    <td>{event.actor}</td>
                    <td>{new Date(event.createdAt).toLocaleString()}</td>
                    <td><details><summary>View</summary><pre style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere", maxHeight: 240, overflow: "auto" }}>{JSON.stringify({ targetType: event.targetType, targetId: event.targetId, details: event.details }, null, 2)}</pre></details></td>
                  </tr>
                ))}</tbody>
              </table></div>
            ) : <p>No organization audit events have been recorded yet.</p>}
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
      ) : !initialOrgsAvailable ? (
        <div role="alert" className={styles.zeroState}>
          <WarningCircle size={40} color="var(--color-danger, #ef4444)" />
          <h2>Organization data is unavailable</h2>
          <p>The platform could not verify whether you have an organization. No empty account state is being inferred.</p>
          <button type="button" className="btn btn--secondary" onClick={() => router.refresh()}>Retry</button>
        </div>
      ) : (
        /* Zero State when user has no teams */
        <div className={styles.zeroState}>
          <div className={styles.zeroStateIcon}>
            <Buildings size={48} weight="duotone" />
          </div>
          <h2>Create Your First Team Workspace</h2>
          <p>
            Create an organization workspace for members, workflows, and verified-skill agent seats.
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
                    Transfer legacy workflow ownership from {transferAgent.name}
                  </h3>
                  <p style={{ margin: 0, fontSize: "var(--text-xs)", color: "var(--text-secondary)" }}>
                    Reassign organization workflows that are owned by this legacy membership identity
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
              This action changes ownership of matching workflow records only. It does not transfer agent execution history, active jobs, connector credentials, or other duties.
            </div>

            <form onSubmit={handleTransferAgent} style={{ display: "flex", flexDirection: "column", gap: "var(--space-4)" }}>
              <div>
                <label style={{ display: "block", fontSize: "var(--text-xs)", fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.08em", color: "var(--text-secondary)", marginBottom: "var(--space-2)" }}>
                  Assign Workflow Ownership To *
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
                  Audit Note (Optional)
                </label>
                <textarea
                  rows={3}
                  className={styles.formInput}
                  placeholder="Summarize why workflow ownership is changing."
                  maxLength={500}
                  value={transferNotes}
                  onChange={(e) => setTransferNotes(e.target.value)}
                  style={{ resize: "vertical" }}
                />
                <small>Stored in organization audit history. Do not include credentials or sensitive personal data.</small>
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
                    <span>Reassigning workflows…</span>
                    </>
                  ) : (
                    <>
                      <Check size={16} weight="bold" />
                      <span>Reassign Workflows</span>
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
