"use client";

import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { ArrowsClockwise, CheckCircle, Copy, ShieldWarning } from "@phosphor-icons/react";

type KillSwitchScope = "GLOBAL" | "CAPABILITY" | "AGENT" | "TENANT";
type VoteContext =
  | { kind: "activation"; targetId: string; payload: string }
  | { kind: "deactivation"; targetId: string; payload: string };

interface KillSwitchProposal {
  proposalId: string;
  reason: string;
  initiatedBy: string;
  status: string;
  threshold: number;
  totalTrustees: number;
  eligibleTrusteeDids: string[];
  expiresAt: string;
  timelockSeconds: number;
  approvedAt: string | null;
  createdAt: string;
  signaturePayload: string;
  signatures: Array<{ trusteeDid: string; signature: string; timestamp: number }>;
}

interface KillSwitchOrder {
  orderId: string;
  scope: KillSwitchScope;
  target: string;
  reason: string;
  initiatedBy: string;
  consortiumId: string | null;
  tenantId: string | null;
  status: string;
  active: boolean;
  consensusRequired: boolean;
  threshold: number;
  totalTrustees: number;
  eligibleTrusteeDids: string[];
  createdAt: string;
  proposalExpiresAt: string | null;
  activatedAt: string | null;
  deactivatedAt: string | null;
  signaturePayload: string;
  signatures: Array<{ trusteeDid: string; signature: string; timestamp: number }>;
  deactivationProposals: KillSwitchProposal[];
}

interface ApiResponse {
  error?: string;
  code?: string;
  order?: KillSwitchOrder;
  orders?: KillSwitchOrder[];
  proposal?: KillSwitchProposal;
  approved?: boolean;
  validSignatureCount?: number;
  requiredSignatures?: number;
  remainingNeeded?: number;
  success?: boolean;
}

const fieldStyle = {
  background: "var(--surface-2)",
  border: "1px solid var(--border-default)",
  borderRadius: "6px",
  color: "var(--text-primary)",
  fontSize: "0.9rem",
  padding: "9px 10px",
  width: "100%",
};

const panelStyle = {
  background: "var(--surface-1)",
  border: "1px solid var(--border-default)",
  borderRadius: "10px",
  padding: "1rem",
};

function dateLabel(value: string | null): string {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "Unknown" : date.toLocaleString();
}

async function readResponse(response: Response): Promise<ApiResponse> {
  try {
    return await response.json() as ApiResponse;
  } catch {
    return { error: `The server returned an unreadable response (HTTP ${response.status}).` };
  }
}

export default function KillSwitchConsole() {
  const [orders, setOrders] = useState<KillSwitchOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [notice, setNotice] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const [busyAction, setBusyAction] = useState("");
  const [selectedOrderId, setSelectedOrderId] = useState("");
  const [scope, setScope] = useState<KillSwitchScope>("CAPABILITY");
  const [target, setTarget] = useState("");
  const [tenantId, setTenantId] = useState("");
  const [consortiumId, setConsortiumId] = useState("");
  const [reason, setReason] = useState("");
  const [consensusRequired, setConsensusRequired] = useState(false);
  const [deactivationReason, setDeactivationReason] = useState("");
  const [voteContext, setVoteContext] = useState<VoteContext | null>(null);
  const [trusteeDid, setTrusteeDid] = useState("");
  const [signature, setSignature] = useState("");

  const selectedOrder = useMemo(
    () => orders.find((order) => order.orderId === selectedOrderId) ?? null,
    [orders, selectedOrderId],
  );
  const activeCount = orders.filter((order) => order.active).length;
  const pendingCount = orders.filter((order) => order.status === "PENDING_CONSENSUS").length;
  const scopeRequiresConsensus = scope === "GLOBAL" || scope === "TENANT";

  const refreshOrders = useCallback(async () => {
    setLoading(true);
    setLoadError("");
    try {
      const response = await fetch("/api/agent-passport/kill-switch", { cache: "no-store" });
      const body = await readResponse(response);
      if (!response.ok || !Array.isArray(body.orders)) {
        throw new Error(body.error ?? `Emergency orders could not be loaded (HTTP ${response.status}).`);
      }
      setOrders(body.orders);
      setSelectedOrderId((current) =>
        body.orders?.some((order) => order.orderId === current) ? current : body.orders?.[0]?.orderId ?? "",
      );
    } catch (error) {
      const message = error instanceof Error ? error.message : "Emergency orders could not be loaded.";
      setLoadError(message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshOrders();
  }, [refreshOrders]);

  async function postAction(payload: Record<string, unknown>): Promise<ApiResponse> {
    const response = await fetch("/api/agent-passport/kill-switch", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      cache: "no-store",
      body: JSON.stringify(payload),
    });
    const body = await readResponse(response);
    if (!response.ok) throw new Error(body.error ?? `The request failed (HTTP ${response.status}).`);
    return body;
  }

  async function createOrder(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const actualTenantId = scope === "TENANT" ? tenantId.trim() : undefined;
    const actualTarget = scope === "GLOBAL" ? "*" : scope === "TENANT" ? actualTenantId ?? "" : target.trim();
    const needsConsensus = scopeRequiresConsensus || consensusRequired;
    if (needsConsensus && !consortiumId.trim()) {
      setNotice({ type: "error", text: "Choose a persisted consortium with enough verified, active trustees before creating this order." });
      return;
    }

    setBusyAction("create");
    setNotice(null);
    try {
      const body = await postAction({
        scope,
        target: actualTarget,
        reason: reason.trim(),
        ...(actualTenantId ? { tenantId: actualTenantId } : {}),
        ...(consortiumId.trim() ? { consortiumId: consortiumId.trim() } : {}),
        consensusRequired: needsConsensus,
      });
      if (!body.order) throw new Error("The server did not return the persisted emergency order.");
      setNotice({
        type: "success",
        text: body.order.active
          ? `Emergency order ${body.order.orderId} is active.`
          : `Emergency order ${body.order.orderId} is awaiting trustee approval.`,
      });
      setReason("");
      setTarget("");
      setSelectedOrderId(body.order.orderId);
      await refreshOrders();
    } catch (error) {
      setNotice({ type: "error", text: error instanceof Error ? error.message : "Emergency order could not be created." });
    } finally {
      setBusyAction("");
    }
  }

  async function proposeDeactivation(order: KillSwitchOrder) {
    setBusyAction(`deactivate:${order.orderId}`);
    setNotice(null);
    try {
      if (order.consensusRequired) {
        const body = await postAction({
          action: "propose_deactivation",
          orderId: order.orderId,
          reason: deactivationReason.trim() || "Administrator requested emergency order deactivation.",
        });
        if (!body.proposal) throw new Error("The server did not return a persisted deactivation proposal.");
        setVoteContext({ kind: "deactivation", targetId: body.proposal.proposalId, payload: body.proposal.signaturePayload });
        setNotice({ type: "success", text: `Deactivation proposal created. It needs ${body.proposal.threshold} of ${body.proposal.totalTrustees} trustee signatures.` });
      } else {
        await postAction({
          action: "deactivate",
          orderId: order.orderId,
          reason: deactivationReason.trim() || "Administrator requested emergency order deactivation.",
        });
        setNotice({ type: "success", text: `Emergency order ${order.orderId} was deactivated.` });
      }
      setDeactivationReason("");
      await refreshOrders();
    } catch (error) {
      setNotice({ type: "error", text: error instanceof Error ? error.message : "Emergency order could not be deactivated." });
    } finally {
      setBusyAction("");
    }
  }

  async function submitVote(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!voteContext) return;
    setBusyAction("vote");
    setNotice(null);
    try {
      const body = await postAction({
        action: voteContext.kind === "activation" ? "vote" : "vote_deactivation",
        ...(voteContext.kind === "activation" ? { orderId: voteContext.targetId } : { proposalId: voteContext.targetId }),
        trusteeDid: trusteeDid.trim(),
        signature: signature.trim(),
      });
      setNotice({
        type: "success",
        text: body.approved
          ? `Quorum reached: ${body.validSignatureCount} of ${body.requiredSignatures} required signatures. The decision is approved.`
          : `Signature recorded: ${body.validSignatureCount} valid, ${body.remainingNeeded} still needed.`,
      });
      setVoteContext(null);
      setTrusteeDid("");
      setSignature("");
      await refreshOrders();
    } catch (error) {
      setNotice({ type: "error", text: error instanceof Error ? error.message : "Trustee vote could not be recorded." });
    } finally {
      setBusyAction("");
    }
  }

  async function copyPayload(payload: string) {
    try {
      await navigator.clipboard.writeText(payload);
      setNotice({ type: "success", text: "Canonical signature payload copied. Sign it with the trustee's private key outside this page." });
    } catch {
      setNotice({ type: "error", text: "Clipboard access was denied. Select and copy the signature payload manually." });
    }
  }

  function beginActivationVote(order: KillSwitchOrder) {
    setVoteContext({ kind: "activation", targetId: order.orderId, payload: order.signaturePayload });
    setTrusteeDid("");
    setSignature("");
  }

  function beginDeactivationVote(proposal: KillSwitchProposal) {
    setVoteContext({ kind: "deactivation", targetId: proposal.proposalId, payload: proposal.signaturePayload });
    setTrusteeDid("");
    setSignature("");
  }

  return (
    <section aria-labelledby="kill-switch-heading" style={{ ...panelStyle, marginTop: "2rem" }}>
      <header style={{ alignItems: "flex-start", display: "flex", flexWrap: "wrap", gap: "1rem", justifyContent: "space-between" }}>
        <div>
          <div style={{ alignItems: "center", display: "flex", gap: "8px" }}>
            <ShieldWarning size={24} color="var(--accent)" aria-hidden="true" />
            <h2 id="kill-switch-heading" style={{ fontSize: "1.25rem", fontWeight: 600, margin: 0 }}>Emergency controls</h2>
          </div>
          <p style={{ color: "var(--text-secondary)", fontSize: "0.9rem", margin: "0.5rem 0 0" }}>
            Persistent emergency orders gate agent and workflow execution. Broad freezes require trustee quorum; narrow agent or capability freezes can be immediate.
          </p>
        </div>
        <button type="button" onClick={() => void refreshOrders()} disabled={loading} className="btn btn--secondary" aria-label="Refresh emergency orders">
          <span style={{ alignItems: "center", display: "inline-flex", gap: "6px" }}><ArrowsClockwise size={16} aria-hidden="true" />{loading ? "Refreshing…" : "Refresh"}</span>
        </button>
      </header>

      {notice && <p role={notice.type === "error" ? "alert" : "status"} aria-live="polite" style={{ color: notice.type === "error" ? "#ef4444" : "#16a34a", margin: "1rem 0 0" }}>{notice.text}</p>}
      {loadError && <div role="alert" style={{ background: "rgba(239,68,68,0.08)", border: "1px solid rgba(239,68,68,0.3)", borderRadius: "8px", marginTop: "1rem", padding: "0.85rem" }}>
        <p style={{ margin: 0 }}>{loadError}</p>
        <p style={{ color: "var(--text-secondary)", fontSize: "0.85rem", margin: "0.5rem 0 0" }}>No emergency-order state is being claimed while the persistent store cannot be read.</p>
      </div>}

      <div style={{ display: "flex", flexWrap: "wrap", gap: "0.75rem", margin: "1rem 0" }}>
        <span style={panelStyle}>Active in latest 100: <strong>{loading ? "…" : activeCount}</strong></span>
        <span style={panelStyle}>Awaiting quorum in latest 100: <strong>{loading ? "…" : pendingCount}</strong></span>
      </div>

      <form onSubmit={createOrder} style={{ ...panelStyle, display: "grid", gap: "0.8rem", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))" }}>
        <h3 style={{ fontSize: "1rem", gridColumn: "1 / -1", margin: 0 }}>Create emergency order</h3>
        <label style={{ display: "grid", gap: "5px", fontSize: "0.85rem" }}>
          Scope
          <select value={scope} onChange={(event) => { setScope(event.target.value as KillSwitchScope); setTarget(""); }} style={fieldStyle}>
            <option value="CAPABILITY">Capability</option><option value="AGENT">Agent</option><option value="TENANT">Tenant</option><option value="GLOBAL">Global</option>
          </select>
        </label>
        {scope === "TENANT" ? (
          <label style={{ display: "grid", gap: "5px", fontSize: "0.85rem" }}>Tenant ID<input required value={tenantId} onChange={(event) => setTenantId(event.target.value)} maxLength={128} style={fieldStyle} /></label>
        ) : scope !== "GLOBAL" ? (
          <label style={{ display: "grid", gap: "5px", fontSize: "0.85rem" }}>Target<input required value={target} onChange={(event) => setTarget(event.target.value)} maxLength={256} placeholder={scope === "CAPABILITY" ? "skill.name or namespace.*" : "Agent seat or workflow ID"} style={fieldStyle} /></label>
        ) : <div style={{ alignSelf: "end", color: "var(--text-secondary)", fontSize: "0.85rem", paddingBottom: "9px" }}>Global target: <code>*</code></div>}
        <label style={{ display: "grid", gap: "5px", fontSize: "0.85rem" }}>Reason<textarea required minLength={10} maxLength={1000} value={reason} onChange={(event) => setReason(event.target.value)} rows={2} style={{ ...fieldStyle, resize: "vertical" }} /></label>
        {(scopeRequiresConsensus || consensusRequired) && <label style={{ display: "grid", gap: "5px", fontSize: "0.85rem" }}>Trustee consortium ID<input required value={consortiumId} onChange={(event) => setConsortiumId(event.target.value)} maxLength={128} style={fieldStyle} /></label>}
        {!scopeRequiresConsensus && <label style={{ alignItems: "center", alignSelf: "end", display: "flex", gap: "8px", fontSize: "0.85rem" }}><input type="checkbox" checked={consensusRequired} onChange={(event) => setConsensusRequired(event.target.checked)} />Require trustee quorum for activation and deactivation</label>}
        <div style={{ alignItems: "end", display: "flex" }}><button type="submit" className="btn btn--primary" disabled={busyAction === "create" || loading}>{busyAction === "create" ? "Creating…" : scopeRequiresConsensus || consensusRequired ? "Propose order" : "Activate order"}</button></div>
      </form>

      <div style={{ display: "grid", gap: "1rem", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 320px), 1fr))", marginTop: "1rem" }}>
        <div style={{ ...panelStyle, minWidth: 0 }}>
          <h3 style={{ fontSize: "1rem", margin: "0 0 0.75rem" }}>Persisted orders · latest 100</h3>
          {loading && orders.length === 0 && <p role="status" style={{ color: "var(--text-secondary)" }}>Loading emergency orders…</p>}
          {!loading && !loadError && orders.length === 0 && <p style={{ color: "var(--text-secondary)" }}>No emergency orders have been recorded.</p>}
          <div style={{ display: "grid", gap: "0.5rem" }}>
            {orders.map((order) => (
              <button key={order.orderId} type="button" onClick={() => { setSelectedOrderId(order.orderId); setVoteContext(null); }} aria-pressed={selectedOrderId === order.orderId} style={{ ...fieldStyle, cursor: "pointer", textAlign: "left", borderColor: selectedOrderId === order.orderId ? "var(--accent)" : "var(--border-default)" }}>
                <strong style={{ display: "block" }}>{order.scope}: {order.target}</strong>
                <span style={{ color: "var(--text-secondary)", fontSize: "0.8rem" }}>{order.status} · {dateLabel(order.createdAt)}</span>
              </button>
            ))}
          </div>
        </div>

        <div style={{ ...panelStyle, minWidth: 0 }}>
          {!selectedOrder ? <p style={{ color: "var(--text-secondary)" }}>Select an emergency order to review its scope, signatures, and available actions.</p> : <>
            <div style={{ alignItems: "flex-start", display: "flex", flexWrap: "wrap", gap: "0.5rem", justifyContent: "space-between" }}>
              <div><h3 style={{ fontSize: "1rem", margin: 0 }}>{selectedOrder.scope} order · {selectedOrder.target}</h3><p style={{ color: "var(--text-secondary)", fontSize: "0.8rem", margin: "0.4rem 0" }}>{selectedOrder.orderId} · {selectedOrder.status}</p></div>
              <span style={{ fontSize: "0.8rem" }}>{selectedOrder.signatures.length} / {selectedOrder.threshold || "—"} approvals</span>
            </div>
            <dl style={{ display: "grid", gap: "0.35rem", gridTemplateColumns: "max-content 1fr", fontSize: "0.85rem", margin: "0.75rem 0" }}>
              <dt>Reason</dt><dd style={{ margin: 0 }}>{selectedOrder.reason}</dd>
              <dt>Created</dt><dd style={{ margin: 0 }}>{dateLabel(selectedOrder.createdAt)}</dd>
              <dt>Consortium</dt><dd style={{ margin: 0 }}>{selectedOrder.consortiumId ?? "Not required"}</dd>
              <dt>Eligible trustees</dt><dd style={{ margin: 0, overflowWrap: "anywhere" }}>{selectedOrder.eligibleTrusteeDids.length ? selectedOrder.eligibleTrusteeDids.join(", ") : "None"}</dd>
            </dl>

            {selectedOrder.status === "PENDING_CONSENSUS" && <button type="button" className="btn btn--secondary" onClick={() => beginActivationVote(selectedOrder)}>Prepare activation vote</button>}
            {selectedOrder.active && <div style={{ display: "grid", gap: "0.5rem", marginTop: "0.75rem" }}>
              <label style={{ display: "grid", gap: "5px", fontSize: "0.8rem" }}>Deactivation reason<input value={deactivationReason} onChange={(event) => setDeactivationReason(event.target.value)} maxLength={1000} placeholder="Why should this order be lifted?" style={fieldStyle} /></label>
              <button type="button" className="btn btn--secondary" disabled={busyAction === `deactivate:${selectedOrder.orderId}`} onClick={() => void proposeDeactivation(selectedOrder)}>
                {busyAction === `deactivate:${selectedOrder.orderId}` ? "Submitting…" : selectedOrder.consensusRequired ? "Propose quorum deactivation" : "Deactivate order"}
              </button>
            </div>}

            {selectedOrder.signatures.length > 0 && <div style={{ marginTop: "0.75rem" }}><strong style={{ fontSize: "0.85rem" }}>Recorded activation signatures</strong><ul style={{ fontSize: "0.8rem", margin: "0.4rem 0", paddingLeft: "1.2rem" }}>{selectedOrder.signatures.map((item) => <li key={item.trusteeDid}>{item.trusteeDid} · {new Date(item.timestamp * 1000).toLocaleString()}</li>)}</ul></div>}

            {selectedOrder.deactivationProposals.map((proposal) => <div key={proposal.proposalId} style={{ ...panelStyle, marginTop: "0.75rem" }}>
              <strong style={{ fontSize: "0.85rem" }}>Deactivation proposal · {proposal.status}</strong>
              <p style={{ color: "var(--text-secondary)", fontSize: "0.8rem", margin: "0.35rem 0" }}>{proposal.reason} · {proposal.signatures.length} / {proposal.threshold} approvals</p>
              {proposal.status === "PENDING_CONSENSUS" && <button type="button" className="btn btn--secondary" onClick={() => beginDeactivationVote(proposal)}>Prepare deactivation vote</button>}
              {proposal.status === "APPROVED" && <p role="status" style={{ fontSize: "0.8rem", margin: "0.35rem 0" }}>{proposal.timelockSeconds > 0 ? `Approved; deactivation is scheduled after a ${proposal.timelockSeconds}-second timelock.` : "Approved and deactivated."}</p>}
            </div>)}

            {voteContext && <form onSubmit={submitVote} style={{ ...panelStyle, display: "grid", gap: "0.65rem", marginTop: "0.8rem" }}>
              <h4 style={{ margin: 0 }}>{voteContext.kind === "activation" ? "Sign activation proposal" : "Sign deactivation proposal"}</h4>
              <p style={{ color: "var(--text-secondary)", fontSize: "0.8rem", margin: 0 }}>The canonical payload is shown for offline signing. The trustee private key never enters SkillOS.</p>
              <pre style={{ background: "var(--surface-2)", borderRadius: "6px", fontSize: "0.72rem", overflowX: "auto", padding: "0.6rem", whiteSpace: "pre-wrap", wordBreak: "break-all" }}>{voteContext.payload}</pre>
              <button type="button" className="btn btn--secondary" onClick={() => void copyPayload(voteContext.payload)}><Copy size={15} aria-hidden="true" /> Copy canonical payload</button>
              <label style={{ display: "grid", gap: "5px", fontSize: "0.85rem" }}>Trustee DID<input required value={trusteeDid} onChange={(event) => setTrusteeDid(event.target.value)} maxLength={256} style={fieldStyle} /></label>
              <label style={{ display: "grid", gap: "5px", fontSize: "0.85rem" }}>Ed25519 signature (128 hex characters)<input required pattern="[0-9a-fA-F]{128}" value={signature} onChange={(event) => setSignature(event.target.value)} maxLength={128} style={fieldStyle} /></label>
              <div style={{ display: "flex", gap: "0.5rem" }}><button type="submit" className="btn btn--primary" disabled={busyAction === "vote"}>{busyAction === "vote" ? "Verifying…" : "Verify and record signature"}</button><button type="button" className="btn btn--secondary" onClick={() => setVoteContext(null)}>Close</button></div>
            </form>}
          </>}
        </div>
      </div>
      <p style={{ alignItems: "center", color: "var(--text-secondary)", display: "flex", fontSize: "0.8rem", gap: "6px", margin: "1rem 0 0" }}><CheckCircle size={15} aria-hidden="true" /> Enforcement checks persistent order state before each agent or workflow skill execution. In-flight provider requests cannot be interrupted.</p>
    </section>
  );
}
