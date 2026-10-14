"use client";

import { useState, useEffect } from "react";
import {
  ShieldWarning,
  CheckCircle,
  Warning,
  Lock,
  LockOpen,
  ArrowsClockwise,
  UsersThree,
} from "@phosphor-icons/react";

interface KillSwitchSignature {
  trusteeId: string;
  signature: string;
  timestamp: number;
  casUri?: string;
  casDigest?: string;
  casByteSize?: number;
}

interface DeactivationProposal {
  proposalId: string;
  orderId: string;
  reason: string;
  initiatedBy: string;
  threshold: number;
  signatures: KillSwitchSignature[];
  status: string;
}

interface KillSwitchOrder {
  orderId: string;
  scope: "GLOBAL" | "CAPABILITY" | "AGENT" | "TENANT";
  target: string;
  reason: string;
  activatedAt: number;
  activatedBy: string;
  active: boolean;
  status?: string;
  consensusRequired?: boolean;
  threshold?: number;
  totalTrustees?: number;
  signatures?: KillSwitchSignature[];
  deactivationProposal?: DeactivationProposal;
  requireHardwareSigners?: boolean;
  requireQuantumResistance?: boolean;
  quantumPosture?: string;
  pqcSunsetEpoch?: number;
}

export default function KillSwitchConsole() {
  const [orders, setOrders] = useState<KillSwitchOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionNotice, setActionNotice] = useState<string | null>(null);

  // Form state
  const [scope, setScope] = useState<"TENANT" | "GLOBAL" | "CAPABILITY" | "AGENT">("TENANT");
  const [target, setTarget] = useState("");
  const [reason, setReason] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const fetchOrders = async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/agent-passport/kill-switch");
      if (!res.ok) throw new Error("Failed to load kill switch orders");
      const data = await res.json();
      setOrders(data.orders || []);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Error fetching orders");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchOrders();
  }, []);

  const handleCreateOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!target.trim() || !reason.trim()) return;

    setSubmitting(true);
    setError(null);
    setActionNotice(null);

    try {
      const res = await fetch("/api/agent-passport/kill-switch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          scope,
          target: target.trim(),
          reason: reason.trim(),
        }),
      });

      const data = await res.json();
      if (!res.ok && res.status !== 202) {
        throw new Error(data.error || "Failed to initiate kill switch order");
      }

      if (res.status === 202 && data.consensusNotice) {
        setActionNotice(data.consensusNotice);
      } else {
        setActionNotice(`Kill switch order ${data.order.orderId} executed successfully.`);
      }

      setTarget("");
      setReason("");
      await fetchOrders();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Operation failed");
    } finally {
      setSubmitting(false);
    }
  };

  const signHardwareToken = async (challengeHex: string) => {
    if (typeof window !== "undefined" && window.PublicKeyCredential) {
      try {
        const challengeBytes = new Uint8Array(
          challengeHex.match(/.{1,2}/g)?.map((byte) => parseInt(byte, 16)) || [0]
        );
        const assertion = (await navigator.credentials.get({
          publicKey: {
            challenge: challengeBytes,
            timeout: 60000,
            userVerification: "preferred",
          },
        })) as any;

        if (assertion?.response) {
          const clientDataJSON = btoa(
            String.fromCharCode(...new Uint8Array(assertion.response.clientDataJSON))
          );
          const authenticatorData = Array.from(new Uint8Array(assertion.response.authenticatorData))
            .map((b) => b.toString(16).padStart(2, "0"))
            .join("");
          const signatureHex = Array.from(new Uint8Array(assertion.response.signature))
            .map((b) => b.toString(16).padStart(2, "0"))
            .join("");

          return {
            signerType: "WEBAUTHN_FIDO2" as const,
            signatureHex,
            publicKeyHex: "",
            algorithm: "ES256" as const,
            webAuthn: {
              clientDataJSON,
              authenticatorData,
              userPresent: true,
              userVerified: true,
            },
          };
        }
      } catch (err) {
        console.warn("Hardware token ceremony cancelled or unavailable, falling back:", err);
      }
    }
    return null;
  };

  const handleVoteActivation = async (orderId: string, useHardware = false) => {
    try {
      let signatureProof: any = undefined;
      let signatureStr = "00".repeat(64);

      if (useHardware) {
        const hwProof = await signHardwareToken(orderId);
        if (hwProof) {
          signatureProof = hwProof;
          signatureStr = hwProof.signatureHex;
        }
      }

      const res = await fetch("/api/agent-passport/kill-switch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "vote",
          orderId,
          trusteeId: "did:skillos:trustee:security-lead",
          signature: signatureStr,
          signatureProof,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to vote on order");
      setActionNotice(`Consensus signature submitted for ${orderId} (${signatureProof ? "FIDO2 Hardware Token" : "Software Key"})`);
      await fetchOrders();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Vote submission failed");
    }
  };

  const handleProposeDeactivation = async (orderId: string) => {
    try {
      const res = await fetch("/api/agent-passport/kill-switch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "deactivate",
          orderId,
          reason: "Incident resolved by security director review",
        }),
      });
      const data = await res.json();
      if (!res.ok && res.status !== 202) throw new Error(data.error || "Deactivation failed");

      if (res.status === 202) {
        setActionNotice(data.message || "Deactivation proposal initiated (2-of-3 consensus required).");
      } else {
        setActionNotice(`Kill switch ${orderId} successfully deactivated.`);
      }
      await fetchOrders();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Deactivation failed");
    }
  };

  const handleVoteDeactivation = async (orderId: string, useHardware = false) => {
    try {
      let signatureProof: any = undefined;
      let signatureStr = "00".repeat(64);

      if (useHardware) {
        const hwProof = await signHardwareToken(`deact_${orderId}`);
        if (hwProof) {
          signatureProof = hwProof;
          signatureStr = hwProof.signatureHex;
        }
      }

      const res = await fetch("/api/agent-passport/kill-switch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "vote_deactivation",
          orderId,
          trusteeId: "did:skillos:trustee:compliance-guardian",
          signature: signatureStr,
          signatureProof,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to vote on deactivation");
      setActionNotice(`Deactivation consensus vote registered for ${orderId} (${signatureProof ? "FIDO2 Hardware Token" : "Software Key"})`);
      await fetchOrders();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Vote submission failed");
    }
  };

  const activeCount = orders.filter((o) => o.active && o.status !== "PENDING_CONSENSUS").length;
  const pendingActivationCount = orders.filter((o) => o.status === "PENDING_CONSENSUS").length;
  const pendingDeactivationCount = orders.filter(
    (o) => o.deactivationProposal?.status === "PENDING_CONSENSUS"
  ).length;

  return (
    <section style={{ background: "var(--surface-1)", padding: "1.5rem", borderRadius: "12px", border: "1px solid var(--border-default)", marginTop: "2rem" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "1rem", marginBottom: "1.5rem" }}>
        <div>
          <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
            <UsersThree size={24} color="var(--accent)" />
            <h2 style={{ fontSize: "1.25rem", fontWeight: 600, margin: 0 }}>
              Consortium Emergency Kill-Switch & Consensus Quorum
            </h2>
          </div>
          <p style={{ fontSize: "0.85rem", color: "var(--text-secondary)", marginTop: "0.25rem" }}>
            Symmetric 2-of-3 Multi-Signature Consensus for tenant-wide freezes and deactivations. Protects against single-operator account compromise.
          </p>
        </div>

        <button
          type="button"
          onClick={fetchOrders}
          className="btn btn--secondary"
          style={{ display: "inline-flex", alignItems: "center", gap: "6px", fontSize: "0.85rem" }}
        >
          <ArrowsClockwise size={16} /> Refresh
        </button>
      </div>

      {/* Metrics Row */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: "1rem", marginBottom: "1.5rem" }}>
        <div style={{ background: "var(--surface-2)", padding: "1rem", borderRadius: "8px", border: "1px solid var(--border-default)" }}>
          <div style={{ fontSize: "0.75rem", color: "var(--text-tertiary)" }}>Active Freezes</div>
          <div style={{ fontSize: "1.4rem", fontWeight: 700, color: activeCount > 0 ? "#f87171" : "#4ade80", marginTop: "4px" }}>
            {activeCount}
          </div>
        </div>

        <div style={{ background: "var(--surface-2)", padding: "1rem", borderRadius: "8px", border: "1px solid var(--border-default)" }}>
          <div style={{ fontSize: "0.75rem", color: "var(--text-tertiary)" }}>Pending Activation (2-of-3)</div>
          <div style={{ fontSize: "1.4rem", fontWeight: 700, color: pendingActivationCount > 0 ? "#fbbf24" : "var(--text-primary)", marginTop: "4px" }}>
            {pendingActivationCount}
          </div>
        </div>

        <div style={{ background: "var(--surface-2)", padding: "1rem", borderRadius: "8px", border: "1px solid var(--border-default)" }}>
          <div style={{ fontSize: "0.75rem", color: "var(--text-tertiary)" }}>Pending Deactivation (2-of-3)</div>
          <div style={{ fontSize: "1.4rem", fontWeight: 700, color: pendingDeactivationCount > 0 ? "#60a5fa" : "var(--text-primary)", marginTop: "4px" }}>
            {pendingDeactivationCount}
          </div>
        </div>
      </div>

      {actionNotice && (
        <div style={{ padding: "0.75rem 1rem", background: "rgba(59, 130, 246, 0.15)", border: "1px solid rgba(59, 130, 246, 0.3)", borderRadius: "8px", color: "#60a5fa", fontSize: "0.85rem", marginBottom: "1.5rem" }}>
          {actionNotice}
        </div>
      )}

      {error && (
        <div style={{ padding: "0.75rem 1rem", background: "rgba(239, 68, 68, 0.15)", border: "1px solid rgba(239, 68, 68, 0.3)", borderRadius: "8px", color: "#f87171", fontSize: "0.85rem", marginBottom: "1.5rem" }}>
          {error}
        </div>
      )}

      {/* Initiation Form */}
      <div style={{ background: "var(--surface-2)", padding: "1.25rem", borderRadius: "8px", border: "1px solid var(--border-default)", marginBottom: "1.5rem" }}>
        <h3 style={{ fontSize: "0.95rem", fontWeight: 600, marginBottom: "0.75rem" }}>
          Initiate Emergency Freeze Order
        </h3>
        <form onSubmit={handleCreateOrder} style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: "0.75rem" }}>
          <div>
            <label style={{ fontSize: "0.82rem", color: "var(--text-secondary)", fontWeight: 600, display: "block", marginBottom: "6px" }}>Scope</label>
            <select
              value={scope}
              onChange={(e) => setScope(e.target.value as any)}
              style={{ width: "100%", padding: "0.6rem", borderRadius: "6px", background: "var(--bg-surface)", border: "1px solid var(--border-default)", color: "var(--text-primary)", fontSize: "0.88rem" }}
            >
              <option value="TENANT">TENANT (2-of-3 Multi-Sig)</option>
              <option value="GLOBAL">GLOBAL Consortium (2-of-3 Multi-Sig)</option>
              <option value="CAPABILITY">CAPABILITY (Targeted)</option>
              <option value="AGENT">AGENT (Single ID)</option>
            </select>
          </div>

          <div>
            <label style={{ fontSize: "0.82rem", color: "var(--text-secondary)", fontWeight: 600, display: "block", marginBottom: "6px" }}>Target Identifier</label>
            <input
              type="text"
              placeholder={scope === "TENANT" ? "e.g. org_consortium_alpha" : scope === "CAPABILITY" ? "e.g. financial.*" : "*"}
              value={target}
              onChange={(e) => setTarget(e.target.value)}
              style={{ width: "100%", padding: "0.6rem", borderRadius: "6px", background: "var(--bg-surface)", border: "1px solid var(--border-default)", color: "var(--text-primary)", fontSize: "0.88rem" }}
            />
          </div>

          <div>
            <label style={{ fontSize: "0.82rem", color: "var(--text-secondary)", fontWeight: 600, display: "block", marginBottom: "6px" }}>Emergency Reason</label>
            <input
              type="text"
              placeholder="e.g. Suspected credential exfiltration across tenant"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              style={{ width: "100%", padding: "0.6rem", borderRadius: "6px", background: "var(--bg-surface)", border: "1px solid var(--border-default)", color: "var(--text-primary)", fontSize: "0.88rem" }}
            />
          </div>

          <div style={{ display: "flex", alignItems: "flex-end" }}>
            <button
              type="submit"
              disabled={submitting || !target || !reason}
              className="btn btn--primary"
              style={{ width: "100%", height: "38px" }}
            >
              {submitting ? "Initiating..." : "Execute Order"}
            </button>
          </div>
        </form>
      </div>

      {/* Orders Table */}
      <h3 style={{ fontSize: "0.95rem", fontWeight: 600, marginBottom: "0.75rem" }}>
        Active & Pending Consortium Orders ({orders.length})
      </h3>

      {loading ? (
        <p style={{ fontSize: "0.85rem", color: "var(--text-secondary)" }}>Loading quorum orders...</p>
      ) : orders.length === 0 ? (
        <p style={{ fontSize: "0.85rem", color: "var(--text-secondary)" }}>No active or pending kill switch orders.</p>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: "0.75rem" }}>
          {orders.map((o) => (
            <div
              key={o.orderId}
              style={{
                background: "var(--surface-2)",
                padding: "1rem",
                borderRadius: "8px",
                border: "1px solid var(--border-default)",
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                flexWrap: "wrap",
                gap: "1rem",
              }}
            >
              <div>
                <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                  <span
                    style={{
                      fontSize: "0.7rem",
                      fontWeight: 700,
                      padding: "2px 6px",
                      borderRadius: "4px",
                      background:
                        o.active && o.status !== "PENDING_CONSENSUS"
                          ? "rgba(239, 68, 68, 0.2)"
                          : o.status === "PENDING_CONSENSUS"
                          ? "rgba(251, 191, 36, 0.2)"
                          : "rgba(34, 197, 94, 0.2)",
                      color:
                        o.active && o.status !== "PENDING_CONSENSUS"
                          ? "#f87171"
                          : o.status === "PENDING_CONSENSUS"
                          ? "#fbbf24"
                          : "#4ade80",
                    }}
                  >
                    {o.status === "PENDING_CONSENSUS" ? "PENDING 2-OF-3 CONSENSUS" : o.active ? "FROZEN" : "DEACTIVATED"}
                  </span>
                  {o.requireQuantumResistance && (
                    <span
                      style={{
                        fontSize: "0.65rem",
                        fontWeight: 700,
                        padding: "2px 6px",
                        borderRadius: "4px",
                        background: "rgba(168, 85, 247, 0.2)",
                        color: "#c084fc",
                      }}
                    >
                      PQC ML-DSA
                    </span>
                  )}
                  {o.signatures?.some((s) => s.casUri) && (
                    <span
                      style={{
                        fontSize: "0.65rem",
                        fontWeight: 700,
                        padding: "2px 6px",
                        borderRadius: "4px",
                        background: "rgba(14, 165, 233, 0.2)",
                        color: "#38bdf8",
                      }}
                      title="High-density Content Addressable Storage (CAS) digest reference"
                    >
                      CAS (32B Ref)
                    </span>
                  )}
                  {Boolean(o.pqcSunsetEpoch && o.pqcSunsetEpoch > 0) && (
                    <span
                      style={{
                        fontSize: "0.65rem",
                        fontWeight: 700,
                        padding: "2px 6px",
                        borderRadius: "4px",
                        background:
                          Date.now() >= o.pqcSunsetEpoch! * 1000
                            ? "rgba(239, 68, 68, 0.2)"
                            : "rgba(234, 179, 8, 0.2)",
                        color:
                          Date.now() >= o.pqcSunsetEpoch! * 1000 ? "#f87171" : "#facc15",
                      }}
                      title={`PQC Sunset Epoch: ${new Date(o.pqcSunsetEpoch! * 1000).toISOString()}`}
                    >
                      {Date.now() >= o.pqcSunsetEpoch! * 1000
                        ? "PQC SUNSET ELAPSED"
                        : "PQC SUNSET SCHEDULED"}
                    </span>
                  )}
                  <span style={{ fontWeight: 600, fontSize: "0.9rem" }}>{o.scope}: {o.target}</span>
                </div>
                <div style={{ fontSize: "0.8rem", color: "var(--text-secondary)", marginTop: "4px" }}>
                  {o.reason}
                </div>
                <div style={{ fontSize: "0.75rem", color: "var(--text-tertiary)", marginTop: "4px" }}>
                  Signatures: {o.signatures?.length ?? 1} / {o.threshold ?? 1} threshold &bull; Order ID: <code>{o.orderId}</code>
                </div>
              </div>

              <div style={{ display: "flex", gap: "8px" }}>
                {o.status === "PENDING_CONSENSUS" && (
                  <div style={{ display: "flex", gap: "6px" }}>
                    <button
                      type="button"
                      onClick={() => handleVoteActivation(o.orderId, true)}
                      className="btn btn--primary"
                      style={{ fontSize: "0.75rem", padding: "6px 10px", display: "inline-flex", alignItems: "center", gap: "4px" }}
                      title="Touch physical YubiKey or authenticate with Touch ID / Windows Hello"
                    >
                      <Lock size={14} /> FIDO2 Token
                    </button>
                    <button
                      type="button"
                      onClick={() => handleVoteActivation(o.orderId, false)}
                      className="btn btn--secondary"
                      style={{ fontSize: "0.75rem", padding: "6px 10px" }}
                    >
                      Sign Key
                    </button>
                  </div>
                )}

                {o.active && o.status !== "PENDING_CONSENSUS" && !o.deactivationProposal && (
                  <button
                    type="button"
                    onClick={() => handleProposeDeactivation(o.orderId)}
                    className="btn btn--secondary"
                    style={{ fontSize: "0.8rem", padding: "6px 12px" }}
                  >
                    Propose Deactivation
                  </button>
                )}

                {o.deactivationProposal?.status === "PENDING_CONSENSUS" && (
                  <div style={{ display: "flex", gap: "6px" }}>
                    <button
                      type="button"
                      onClick={() => handleVoteDeactivation(o.orderId, true)}
                      className="btn btn--secondary"
                      style={{ fontSize: "0.75rem", padding: "6px 10px", background: "#3b82f6", color: "white", display: "inline-flex", alignItems: "center", gap: "4px" }}
                      title="Touch physical YubiKey or authenticate with Touch ID / Windows Hello"
                    >
                      <Lock size={14} /> FIDO2 Deactivation
                    </button>
                    <button
                      type="button"
                      onClick={() => handleVoteDeactivation(o.orderId, false)}
                      className="btn btn--secondary"
                      style={{ fontSize: "0.75rem", padding: "6px 10px" }}
                    >
                      Sign Key
                    </button>
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
