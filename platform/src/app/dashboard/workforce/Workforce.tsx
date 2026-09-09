"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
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
} from "@phosphor-icons/react";
import styles from "./Workforce.module.css";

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

export function Workforce({ initialOrgs, currentUserId }: { initialOrgs: OrganizationData[]; currentUserId: string }) {
  const [orgs, setOrgs] = useState<OrganizationData[]>(initialOrgs);
  const [activeOrgId, setActiveOrgId] = useState<string>(initialOrgs[0]?.id ?? "");
  const [showCreateOrg, setShowCreateOrg] = useState(false);
  const [showInviteMember, setShowInviteMember] = useState(false);

  const [orgName, setOrgName] = useState("");
  const [orgDescription, setOrgDescription] = useState("");
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteRole, setInviteRole] = useState<"member" | "admin">("member");

  const [notification, setNotification] = useState<{ type: "success" | "error"; message: string } | null>(null);
  const [isPending, startTransition] = useTransition();

  const activeOrg = orgs.find((o) => o.id === activeOrgId) || orgs[0] || null;
  const isOwnerOrAdmin = activeOrg?.myRole === "owner" || activeOrg?.myRole === "admin";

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

        setOrgs((prev) =>
          prev.map((o) =>
            o.id === activeOrg.id
              ? {
                  ...o,
                  memberCount: o.memberCount + 1,
                  members: [...o.members, data.member],
                }
              : o
          )
        );

        setShowInviteMember(false);
        setInviteEmail("");
        setNotification({
          type: "success",
          message: `Added ${data.member.name} (${data.member.email}) as ${data.member.role}.`,
        });
      } catch (err) {
        setNotification({
          type: "error",
          message: err instanceof Error ? err.message : "Failed to invite member.",
        });
      }
    });
  }

  async function handleRemoveMember(member: OrgMember) {
    if (!activeOrg) return;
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
              Manage organization teams, invite collaborative agents and human operators, and share pooled workflows and connectors.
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

      {/* Create Org Form Card */}
      {showCreateOrg && (
        <form className={styles.formCard} onSubmit={handleCreateOrg}>
          <h3>Create New Organization Workspace</h3>
          <div className={styles.formGrid}>
            <div className={styles.formField}>
              <label htmlFor="teamName">Organization Name *</label>
              <input
                id="teamName"
                type="text"
                className={styles.formInput}
                placeholder="e.g. Acme Engineering, Fintech Ops"
                value={orgName}
                onChange={(e) => setOrgName(e.target.value)}
                required
                autoFocus
              />
            </div>
            <div className={styles.formField}>
              <label htmlFor="teamDesc">Description (optional)</label>
              <input
                id="teamDesc"
                type="text"
                className={styles.formInput}
                placeholder="e.g. Cross-functional autonomous agents team"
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
                <span>Create Organization</span>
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

      {/* Main Workspace Display */}
      {activeOrg ? (
        <>
          {/* Organization Overview Card */}
          <div className={styles.overviewCard}>
            <div className={styles.overviewTop}>
              <div>
                <div className={styles.orgHeading}>
                  <h2>{activeOrg.name}</h2>
                  {activeOrg.verified && (
                    <span className={styles.verifiedBadge} title="Verified Organization">
                      <ShieldCheck size={20} weight="fill" />
                    </span>
                  )}
                  <span className={styles.badge}>{activeOrg.plan.toUpperCase()}</span>
                </div>
                <div className={styles.orgSlug}>org/{activeOrg.slug}</div>
                {activeOrg.description && (
                  <p className={styles.orgDescription}>{activeOrg.description}</p>
                )}
              </div>
            </div>

            <div className={styles.statsGrid}>
              <div className={styles.statItem}>
                <div className={styles.statValue}>{activeOrg.memberCount}</div>
                <div className={styles.statLabel}>Team Members</div>
              </div>
              <div className={styles.statItem}>
                <div className={styles.statValue}>{activeOrg.workflows.length}</div>
                <div className={styles.statLabel}>Team Workflows</div>
              </div>
              <div className={styles.statItem}>
                <div className={styles.statValue}>{activeOrg.connectorCount}</div>
                <div className={styles.statLabel}>Shared Connectors</div>
              </div>
              <div className={styles.statItem}>
                <div className={styles.statValue} style={{ textTransform: "capitalize" }}>
                  {activeOrg.myRole}
                </div>
                <div className={styles.statLabel}>Your Team Role</div>
              </div>
            </div>
          </div>

          {/* Team Members Roster */}
          <div className={styles.sectionContainer}>
            <div className={styles.sectionHeader}>
              <div className={styles.sectionTitle}>
                <UsersThree size={20} weight="bold" />
                <span>Team Roster & Roles</span>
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
                <h3>Invite Member to {activeOrg.name}</h3>
                <div className={styles.formGrid}>
                  <div className={styles.formField}>
                    <label htmlFor="memberEmail">Email Address *</label>
                    <input
                      id="memberEmail"
                      type="email"
                      className={styles.formInput}
                      placeholder="teammate@company.com"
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
                    <th>Member</th>
                    <th>Role</th>
                    <th>Joined</th>
                    {isOwnerOrAdmin && <th style={{ textAlign: "right" }}>Actions</th>}
                  </tr>
                </thead>
                <tbody>
                  {activeOrg.members.map((mem) => {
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
                      <th>Workflow</th>
                      <th>Trigger</th>
                      <th>Status</th>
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
    </div>
  );
}
