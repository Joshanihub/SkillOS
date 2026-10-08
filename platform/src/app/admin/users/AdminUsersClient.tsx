"use client";

import { useState } from "react";
import { X, Crown, CreditCard, User as UserIcon, WarningCircle, Warning } from "@phosphor-icons/react";
import styles from "../Admin.module.css";

type UserDetail = {
  id: string;
  name: string | null;
  email: string | null;
  githubHandle: string | null;
  role: string;
  image: string | null;
  createdAt: string;
  subscription: {
    plan: string;
    status: string;
    currentPeriodEnd: string | null;
  } | null;
  _count: {
    apiKeys: number;
    contributions: number;
    orgMemberships: number;
    supportTickets: number;
  };
};

type UserDialogProps = {
  user: UserDetail;
  onClose: () => void;
  onSuccess: () => void;
};

export function UserDetailDialog({ user, onClose, onSuccess }: UserDialogProps) {
  const [isChangingPlan, setIsChangingPlan] = useState(false);
  const [isChangingRole, setIsChangingRole] = useState(false);
  const [isBanning, setIsBanning] = useState(false);
  const [selectedPlan, setSelectedPlan] = useState(user.subscription?.plan ?? "free");
  const [selectedRole, setSelectedRole] = useState(user.role);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [banReason, setBanReason] = useState("");

  async function handlePlanChange() {
    if (loading) return;
    setLoading(true);
    setError("");

    try {
      const res = await fetch("/api/admin/users/plan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId: user.id, plan: selectedPlan }),
      });

      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error ?? "Failed to change plan");
      }

      onSuccess();
      setIsChangingPlan(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unknown error");
    } finally {
      setLoading(false);
    }
  }

  async function handleRoleChange() {
    if (loading) return;
    setLoading(true);
    setError("");

    try {
      const res = await fetch("/api/admin/users/role", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId: user.id, role: selectedRole }),
      });

      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error ?? "Failed to change role");
      }

      onSuccess();
      setIsChangingRole(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unknown error");
    } finally {
      setLoading(false);
    }
  }

  async function handleBanToggle() {
    if (loading) return;

    const isBanned = user.subscription?.status === "cancelled";
    const action = isBanned ? "unban" : "ban";

    if (!isBanned && !window.confirm(`Are you sure you want to ban ${user.name ?? user.email}?`)) {
      return;
    }

    setLoading(true);
    setError("");

    try {
      const res = await fetch("/api/admin/users/ban", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userId: user.id,
          banned: !isBanned,
          reason: !isBanned ? banReason : undefined,
        }),
      });

      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error ?? `Failed to ${action} user`);
      }

      onSuccess();
      setIsBanning(false);
      setBanReason("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unknown error");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className={styles.dialogOverlay} onClick={onClose}>
      <div className={styles.dialogContent} onClick={(e) => e.stopPropagation()}>
        <div className={styles.dialogHeader}>
          <h2>User Details</h2>
          <button onClick={onClose} className={styles.dialogClose} aria-label="Close">
            <X size={20} weight="bold" />
          </button>
        </div>

        <div className={styles.dialogBody}>
          {/* User identity */}
          <div style={{ display: "flex", alignItems: "center", gap: "var(--space-4)", marginBottom: "var(--space-6)" }}>
            {user.image ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={user.image}
                alt=""
                width={64}
                height={64}
                style={{ borderRadius: "50%", flexShrink: 0 }}
              />
            ) : (
              <div
                style={{
                  width: 64,
                  height: 64,
                  borderRadius: "50%",
                  background: "var(--surface-2)",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  flexShrink: 0,
                }}
              >
                <UserIcon size={32} weight="duotone" color="var(--text-tertiary)" />
              </div>
            )}
            <div>
              <h3 style={{ margin: 0, marginBottom: "var(--space-1)" }}>{user.name ?? "—"}</h3>
              <p style={{ margin: 0, color: "var(--text-tertiary)", fontSize: "var(--text-sm)" }}>
                {user.email}
              </p>
              {user.githubHandle && (
                <p style={{ margin: 0, color: "var(--text-tertiary)", fontSize: "var(--text-sm)" }}>
                  @{user.githubHandle}
                </p>
              )}
            </div>
          </div>

          {error && (
            <div style={{ padding: "var(--space-3)", borderRadius: "var(--radius-md)", background: "rgba(239,68,68,0.12)", border: "1px solid rgba(239,68,68,0.3)", color: "#ef4444", marginBottom: "var(--space-4)", fontSize: "var(--text-sm)", display: "flex", alignItems: "center", gap: "var(--space-2)" }}>
              <WarningCircle size={16} weight="fill" />
              {error}
            </div>
          )}

          {/* Stats grid */}
          <div style={{ display: "grid", gridTemplateColumns: "repeat(2, 1fr)", gap: "var(--space-4)", marginBottom: "var(--space-6)" }}>
            <div className="card" style={{ padding: "var(--space-4)" }}>
              <div style={{ fontSize: "var(--text-xs)", color: "var(--text-tertiary)", marginBottom: "var(--space-1)" }}>API Keys</div>
              <div style={{ fontSize: "var(--text-xl)", fontWeight: 700 }}>{user._count.apiKeys}</div>
            </div>
            <div className="card" style={{ padding: "var(--space-4)" }}>
              <div style={{ fontSize: "var(--text-xs)", color: "var(--text-tertiary)", marginBottom: "var(--space-1)" }}>Contributions</div>
              <div style={{ fontSize: "var(--text-xl)", fontWeight: 700 }}>{user._count.contributions}</div>
            </div>
            <div className="card" style={{ padding: "var(--space-4)" }}>
              <div style={{ fontSize: "var(--text-xs)", color: "var(--text-tertiary)", marginBottom: "var(--space-1)" }}>Organizations</div>
              <div style={{ fontSize: "var(--text-xl)", fontWeight: 700 }}>{user._count.orgMemberships}</div>
            </div>
            <div className="card" style={{ padding: "var(--space-4)" }}>
              <div style={{ fontSize: "var(--text-xs)", color: "var(--text-tertiary)", marginBottom: "var(--space-1)" }}>Support Tickets</div>
              <div style={{ fontSize: "var(--text-xl)", fontWeight: 700 }}>{user._count.supportTickets}</div>
            </div>
          </div>

          {/* Plan management */}
          <div className="card" style={{ padding: "var(--space-4)", marginBottom: "var(--space-4)" }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "var(--space-3)" }}>
              <div style={{ display: "flex", alignItems: "center", gap: "var(--space-2)" }}>
                <CreditCard size={20} weight="duotone" />
                <h3 style={{ margin: 0, fontSize: "var(--text-base)" }}>Plan</h3>
              </div>
              {!isChangingPlan && (
                <button
                  onClick={() => setIsChangingPlan(true)}
                  className="btn btn--secondary btn--sm"
                >
                  Change
                </button>
              )}
            </div>

            {isChangingPlan ? (
              <div>
                <select
                  value={selectedPlan}
                  onChange={(e) => setSelectedPlan(e.target.value)}
                  className="input"
                  style={{ width: "100%", marginBottom: "var(--space-3)" }}
                >
                  <option value="free">Free</option>
                  <option value="pro">Pro</option>
                  <option value="team">Team</option>
                  <option value="enterprise">Enterprise</option>
                </select>
                <div style={{ display: "flex", gap: "var(--space-2)" }}>
                  <button
                    onClick={handlePlanChange}
                    disabled={loading || selectedPlan === (user.subscription?.plan ?? "free")}
                    className="btn btn--primary btn--sm"
                  >
                    {loading ? "Saving..." : "Save Plan"}
                  </button>
                  <button
                    onClick={() => {
                      setIsChangingPlan(false);
                      setSelectedPlan(user.subscription?.plan ?? "free");
                      setError("");
                    }}
                    className="btn btn--secondary btn--sm"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            ) : (
              <div>
                <div style={{ fontSize: "var(--text-lg)", fontWeight: 700, textTransform: "capitalize" }}>
                  {user.subscription?.plan ?? "free"}
                </div>
                <div style={{ fontSize: "var(--text-sm)", color: "var(--text-tertiary)" }}>
                  Status: {user.subscription?.status ?? "active"}
                  {user.subscription?.currentPeriodEnd && ` · Renews ${new Date(user.subscription.currentPeriodEnd).toLocaleDateString()}`}
                </div>
              </div>
            )}
          </div>

          {/* Role management */}
          <div className="card" style={{ padding: "var(--space-4)" }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "var(--space-3)" }}>
              <div style={{ display: "flex", alignItems: "center", gap: "var(--space-2)" }}>
                <Crown size={20} weight="duotone" />
                <h3 style={{ margin: 0, fontSize: "var(--text-base)" }}>Role</h3>
              </div>
              {!isChangingRole && (
                <button
                  onClick={() => setIsChangingRole(true)}
                  className="btn btn--secondary btn--sm"
                >
                  Change
                </button>
              )}
            </div>

            {isChangingRole ? (
              <div>
                <select
                  value={selectedRole}
                  onChange={(e) => setSelectedRole(e.target.value)}
                  className="input"
                  style={{ width: "100%", marginBottom: "var(--space-3)" }}
                >
                  <option value="user">User</option>
                  <option value="admin">Admin</option>
                </select>
                <div style={{ display: "flex", gap: "var(--space-2)" }}>
                  <button
                    onClick={handleRoleChange}
                    disabled={loading || selectedRole === user.role}
                    className="btn btn--primary btn--sm"
                  >
                    {loading ? "Saving..." : "Save Role"}
                  </button>
                  <button
                    onClick={() => {
                      setIsChangingRole(false);
                      setSelectedRole(user.role);
                      setError("");
                    }}
                    className="btn btn--secondary btn--sm"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            ) : (
              <div>
                <div style={{ fontSize: "var(--text-lg)", fontWeight: 700, textTransform: "capitalize" }}>
                  {user.role}
                </div>
              </div>
            )}
          </div>

          {/* Ban/Unban Section */}
          <div className="card" style={{ padding: "var(--space-4)", marginBottom: "var(--space-4)", borderColor: "#ef4444" }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "var(--space-3)" }}>
              <h3 style={{ margin: 0, fontSize: "var(--text-base)", color: "#ef4444" }}>
                Account Status
              </h3>
            </div>

            {isBanning ? (
              <div>
                <textarea
                  value={banReason}
                  onChange={(e) => setBanReason(e.target.value)}
                  placeholder="Reason for ban (optional, for audit log)..."
                  className="input"
                  style={{ width: "100%", minHeight: "60px", marginBottom: "var(--space-3)" }}
                />
                <div style={{ display: "flex", gap: "var(--space-2)" }}>
                  <button
                    onClick={handleBanToggle}
                    disabled={loading}
                    className="btn btn--sm"
                    style={{ background: "#ef4444", color: "white" }}
                  >
                    {loading ? "Processing..." : "Confirm Ban"}
                  </button>
                  <button
                    onClick={() => {
                      setIsBanning(false);
                      setBanReason("");
                      setError("");
                    }}
                    className="btn btn--secondary btn--sm"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            ) : (
              <div>
                {user.subscription?.status === "cancelled" ? (
                  <div>
                    <div style={{ fontSize: "var(--text-sm)", color: "#ef4444", marginBottom: "var(--space-3)", display: "flex", alignItems: "center", gap: "var(--space-2)" }}>
                      <Warning size={16} />
                      This account is currently banned
                    </div>
                    <button
                      onClick={handleBanToggle}
                      disabled={loading}
                      className="btn btn--secondary btn--sm"
                    >
                      {loading ? "Processing..." : "Unban User"}
                    </button>
                  </div>
                ) : (
                  <div>
                    <div style={{ fontSize: "var(--text-sm)", color: "var(--text-secondary)", marginBottom: "var(--space-3)" }}>
                      Account is active. Use this with caution.
                    </div>
                    <button
                      onClick={() => setIsBanning(true)}
                      disabled={loading}
                      className="btn btn--sm"
                      style={{ background: "#ef4444", color: "white" }}
                    >
                      Ban User
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Account info */}
          <div style={{ marginTop: "var(--space-6)", padding: "var(--space-4)", background: "var(--surface-1)", borderRadius: "var(--radius-md)" }}>
            <div style={{ fontSize: "var(--text-xs)", color: "var(--text-tertiary)", marginBottom: "var(--space-2)" }}>
              Account Created
            </div>
            <div style={{ fontSize: "var(--text-sm)" }}>
              {new Date(user.createdAt).toLocaleDateString("en-GB", {
                day: "numeric",
                month: "long",
                year: "numeric",
                hour: "2-digit",
                minute: "2-digit",
              })}
            </div>
            <div style={{ fontSize: "var(--text-xs)", color: "var(--text-tertiary)", marginTop: "var(--space-2)" }}>
              User ID: <code style={{ fontFamily: "var(--font-mono)" }}>{user.id}</code>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
