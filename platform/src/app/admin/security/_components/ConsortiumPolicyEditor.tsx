"use client";

import { useState, useEffect, useCallback } from "react";
import {
  ShieldCheck,
  Warning,
  UsersThree,
  Lock,
  Clock,
  Plus,
  Trash,
  CheckCircle,
  ArrowsClockwise,
  Info,
} from "@phosphor-icons/react";

interface ConsortiumPolicy {
  consortiumId: string;
  name: string;
  activationThreshold: number;
  deactivationThreshold: number;
  totalTrustees: number;
  trusteeDids: string[];
  activationWindowSeconds: number;
  deactivationWindowSeconds: number;
  deactivationTimelockSeconds: number;
  requireHardwareSigners?: boolean;
  requireQuantumResistance?: boolean;
  quantumPosture?: "CLASSICAL" | "HYBRID_TRANSITIONAL" | "POST_QUANTUM_STRICT";
  updatedAt: number;
  updatedBy: string;
}

interface ValidationResult {
  valid: boolean;
  errors: string[];
  warnings: string[];
}

interface TrusteeState {
  did: string;
  name: string;
  role: string;
  status: string;
  expiresAt: string;
}

interface TrusteePossessionChallenge {
  id: string;
  nonce: string;
  message: string;
  expiresAt: number;
}

interface QuorumReadiness {
  available: boolean;
  activeTrusteeCount: number;
  requiredTrusteeCount: number;
  reason: string;
}

export default function ConsortiumPolicyEditor() {
  const [policies, setPolicies] = useState<ConsortiumPolicy[]>([]);
  const [globalDefault, setGlobalDefault] = useState<ConsortiumPolicy | null>(null);
  const [selectedId, setSelectedId] = useState<string>("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<{ text: string; type: "success" | "error" | "warn" } | null>(null);

  // Form Fields
  const [name, setName] = useState("");
  const [activationThreshold, setActivationThreshold] = useState(2);
  const [deactivationThreshold, setDeactivationThreshold] = useState(2);
  const [totalTrustees, setTotalTrustees] = useState(3);
  const [activationWindowSeconds, setActivationWindowSeconds] = useState(3600);
  const [deactivationWindowSeconds, setDeactivationWindowSeconds] = useState(3600);
  const [deactivationTimelockSeconds, setDeactivationTimelockSeconds] = useState(0);
  const [requireHardwareSigners, setRequireHardwareSigners] = useState(false);
  const [requireQuantumResistance, setRequireQuantumResistance] = useState(false);
  const [quantumPosture, setQuantumPosture] = useState<"CLASSICAL" | "HYBRID_TRANSITIONAL" | "POST_QUANTUM_STRICT">("CLASSICAL");
  const [trusteeDids, setTrusteeDids] = useState<string[]>([]);
  const [trusteeStates, setTrusteeStates] = useState<Record<string, TrusteeState>>({});
  const [quorumReadiness, setQuorumReadiness] = useState<QuorumReadiness | null>(null);

  // New Consortium ID (when creating)
  const [isCreatingNew, setIsCreatingNew] = useState(false);
  const [newConsortiumId, setNewConsortiumId] = useState("");

  // New Trustee Enrollment Form
  const [showEnrollModal, setShowEnrollModal] = useState(false);
  const [newTrusteeDid, setNewTrusteeDid] = useState("");
  const [newTrusteeName, setNewTrusteeName] = useState("");
  const [newTrusteeRole, setNewTrusteeRole] = useState("Security Officer");
  const [newTrusteePubKey, setNewTrusteePubKey] = useState("");
  const [newTrusteeEmail, setNewTrusteeEmail] = useState("");
  const [enrolling, setEnrolling] = useState(false);
  const [trusteeChallenge, setTrusteeChallenge] = useState<TrusteePossessionChallenge | null>(null);
  const [trusteeProofSignature, setTrusteeProofSignature] = useState("");
  const [verifyingTrustee, setVerifyingTrustee] = useState(false);
  const verifiedTrusteeCount = trusteeDids.filter((did) => trusteeStates[did]?.status === "ACTIVE").length;

  // Client-side real-time validation
  const [validation, setValidation] = useState<ValidationResult>({ valid: true, errors: [], warnings: [] });

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/agent-passport/consortium-registry");
      if (res.ok) {
        const json = await res.json();
        setPolicies(json.policies || []);
        setGlobalDefault(json.globalDefault || null);
        if (json.policies?.length > 0 && !selectedId) {
          selectPolicy(json.policies[0]);
        } else if (!selectedId && json.globalDefault) {
          selectPolicy(json.globalDefault);
        }
      }
    } catch {
      setNotice({ text: "Failed to connect to Consortium Registry API", type: "error" });
    } finally {
      setLoading(false);
    }
  }, [selectedId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    if (!selectedId || isCreatingNew) {
      setTrusteeStates({});
      setQuorumReadiness(null);
      return;
    }
    let cancelled = false;
    fetch(`/api/agent-passport/consortium-registry?consortiumId=${encodeURIComponent(selectedId)}`, { cache: "no-store" })
      .then(async (response) => response.ok ? response.json() : null)
      .then((json) => {
        if (!cancelled && Array.isArray(json?.trustees)) {
          setTrusteeStates(Object.fromEntries((json.trustees as TrusteeState[]).map((trustee) => [trustee.did, trustee])));
          setQuorumReadiness({
            available: json.quorumExecutionAvailable === true,
            activeTrusteeCount: Number(json.activeTrusteeCount) || 0,
            requiredTrusteeCount: Number(json.requiredTrusteeCount) || 0,
            reason: typeof json.quorumReadinessReason === "string" ? json.quorumReadinessReason : "storage_unavailable",
          });
        } else if (!cancelled) {
          setTrusteeStates({});
          setQuorumReadiness(null);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setTrusteeStates({});
          setQuorumReadiness(null);
        }
      });
    return () => { cancelled = true; };
  }, [selectedId, isCreatingNew]);

  const selectPolicy = (p: ConsortiumPolicy) => {
    setIsCreatingNew(false);
    setSelectedId(p.consortiumId);
    setName(p.name);
    setActivationThreshold(p.activationThreshold);
    setDeactivationThreshold(p.deactivationThreshold);
    setTotalTrustees(p.totalTrustees);
    setActivationWindowSeconds(p.activationWindowSeconds);
    setDeactivationWindowSeconds(p.deactivationWindowSeconds);
    setDeactivationTimelockSeconds(p.deactivationTimelockSeconds);
    setRequireHardwareSigners(p.requireHardwareSigners ?? false);
    setRequireQuantumResistance(p.requireQuantumResistance ?? false);
    setQuantumPosture(p.quantumPosture ?? "CLASSICAL");
    setTrusteeDids(p.trusteeDids || []);
  };

  const handleStartNew = () => {
    setIsCreatingNew(true);
    setSelectedId("");
    setNewConsortiumId("");
    setName("New Consortium Policy");
    setActivationThreshold(3);
    setDeactivationThreshold(3);
    setTotalTrustees(5);
    setActivationWindowSeconds(3600);
    setDeactivationWindowSeconds(3600);
    setDeactivationTimelockSeconds(1800);
    setRequireHardwareSigners(true);
    setRequireQuantumResistance(false);
    setQuantumPosture("HYBRID_TRANSITIONAL");
    setTrusteeDids([]);
    setTrusteeStates({});
  };

  // Real-time validation computation
  useEffect(() => {
    const errs: string[] = [];
    const warns: string[] = [];

    if (activationThreshold < 1) errs.push("Activation threshold must be at least 1.");
    if (deactivationThreshold < 1) errs.push("Deactivation threshold must be at least 1.");
    if (totalTrustees < 1) errs.push("Total trustees pool must be at least 1.");
    if (activationThreshold > totalTrustees) {
      errs.push(`Activation threshold (${activationThreshold}) exceeds total trustees (${totalTrustees}). Quorum is unachievable.`);
    }
    if (deactivationThreshold > totalTrustees) {
      errs.push(`Deactivation threshold (${deactivationThreshold}) exceeds total trustees (${totalTrustees}). Quorum is unachievable.`);
    }
    if (deactivationThreshold < activationThreshold) {
      warns.push(
        `Asymmetric Deactivation Quorum: lifting a freeze (${deactivationThreshold} sigs) requires fewer approvals than activating it (${activationThreshold} sigs). Ensure this aligns with your threat model.`
      );
    }
    if (verifiedTrusteeCount < totalTrustees) {
      warns.push(
        `Only ${verifiedTrusteeCount} trustee key(s) have verified proof of possession; ${totalTrustees} are configured for quorum. Complete trustee key verification before quorum could be achievable.`
      );
    }
    if (deactivationTimelockSeconds > 0 && deactivationTimelockSeconds < 300) {
      warns.push("Timelock is under 5 minutes. Consider at least 15-30 minutes for meaningful review before release.");
    }

    setValidation({ valid: errs.length === 0, errors: errs, warnings: warns });
  }, [activationThreshold, deactivationThreshold, totalTrustees, trusteeDids, trusteeStates, verifiedTrusteeCount, deactivationTimelockSeconds]);

  const handleSavePolicy = async () => {
    const targetConsortiumId = isCreatingNew ? newConsortiumId.trim() : selectedId;
    if (!targetConsortiumId) {
      setNotice({ text: "Consortium ID is required.", type: "error" });
      return;
    }

    if (!validation.valid) {
      setNotice({ text: "Cannot save: please fix validation errors first.", type: "error" });
      return;
    }

    setSaving(true);
    setNotice(null);
    try {
      const res = await fetch("/api/agent-passport/consortium-registry", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "set",
          consortiumId: targetConsortiumId,
          name,
          activationThreshold,
          deactivationThreshold,
          totalTrustees,
          trusteeDids,
          activationWindowSeconds,
          deactivationWindowSeconds,
          deactivationTimelockSeconds,
          requireHardwareSigners,
          requireQuantumResistance,
          quantumPosture,
        }),
      });

      const json = await res.json();
      if (!res.ok) {
        setNotice({ text: json.error || "Failed to save consortium policy", type: "error" });
      } else {
        setNotice({ text: `Policy for "${targetConsortiumId}" saved successfully.`, type: "success" });
        setIsCreatingNew(false);
        setSelectedId(targetConsortiumId);
        await loadData();
      }
    } catch {
      setNotice({ text: "Network error saving policy.", type: "error" });
    } finally {
      setSaving(false);
    }
  };

  const handleRevertDefaults = async () => {
    if (!selectedId || selectedId === "__global__") return;
    if (!confirm(`Revert "${selectedId}" to global default 2-of-3 quorum?`)) return;

    setSaving(true);
    try {
      const res = await fetch("/api/agent-passport/consortium-registry", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ consortiumId: selectedId }),
      });
      if (res.ok) {
        setNotice({ text: `Reverted "${selectedId}" to global default policy.`, type: "success" });
        await loadData();
      } else {
        const err = await res.json();
        setNotice({ text: err.error || "Failed to revert policy.", type: "error" });
      }
    } catch {
      setNotice({ text: "Network error while reverting.", type: "error" });
    } finally {
      setSaving(false);
    }
  };

  const handleEnrollTrustee = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetConsortiumId = isCreatingNew ? newConsortiumId.trim() : selectedId;
    if (!targetConsortiumId || !newTrusteeDid.trim()) {
      setNotice({ text: "Consortium ID and Trustee DID are required.", type: "error" });
      return;
    }
    const publicKeyHex = newTrusteePubKey.trim();
    if (!/^(?!0{64}$)[0-9a-f]{64}$/i.test(publicKeyHex)) {
      setNotice({ text: "Enter a non-zero Ed25519 public key as exactly 64 hexadecimal characters.", type: "error" });
      return;
    }

    setEnrolling(true);
    try {
      const res = await fetch("/api/agent-passport/consortium-registry", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "enroll_trustee",
          consortiumId: targetConsortiumId,
          trustee: {
            did: newTrusteeDid.trim(),
            name: newTrusteeName.trim() || newTrusteeDid.trim(),
            role: newTrusteeRole.trim() || "Trustee",
            publicKeyHex,
            contactEmail: newTrusteeEmail.trim() || undefined,
            expiresAt: Math.floor(Date.now() / 1000) + 31536000, // 1 year
          },
        }),
      });

      const json = await res.json();
      if (res.ok) {
        setTrusteeDids((prev) => (prev.includes(newTrusteeDid.trim()) ? prev : [...prev, newTrusteeDid.trim()]));
        if (json.configured?.status === "ACTIVE") {
          setNotice({ text: `The same unexpired key remains proof-verified for ${newTrusteeDid}.`, type: "success" });
          setShowEnrollModal(false);
          await loadData();
          return;
        }
        const challengeResponse = await fetch("/api/agent-passport/consortium-registry", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "prepare_trustee_challenge",
            consortiumId: targetConsortiumId,
            did: newTrusteeDid.trim(),
          }),
        });
        const challengeJson = await challengeResponse.json();
        if (!challengeResponse.ok) {
          setNotice({ text: challengeJson.error || "Trustee key was saved pending verification, but a possession challenge could not be issued.", type: "error" });
        } else {
          setTrusteeChallenge(challengeJson as TrusteePossessionChallenge);
          setTrusteeProofSignature("");
          setNotice({ text: "Key configuration is pending. Have the trustee sign the exact challenge below, then verify the signature.", type: "warn" });
        }
        await loadData();
      } else {
        setNotice({ text: json.error || "Failed to enroll trustee.", type: "error" });
      }
    } catch {
      setNotice({ text: "Network error enrolling trustee.", type: "error" });
    } finally {
      setEnrolling(false);
    }
  };

  const handleVerifyTrusteePossession = async () => {
    if (!trusteeChallenge || !newTrusteeDid.trim()) return;
    const signatureHex = trusteeProofSignature.trim();
    if (!/^[0-9a-f]{128}$/i.test(signatureHex)) {
      setNotice({ text: "Enter the trustee's 64-byte Ed25519 signature as 128 hexadecimal characters.", type: "error" });
      return;
    }

    setVerifyingTrustee(true);
    try {
      const res = await fetch("/api/agent-passport/consortium-registry", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "verify_trustee_possession",
          consortiumId: isCreatingNew ? newConsortiumId.trim() : selectedId,
          did: newTrusteeDid.trim(),
          challengeId: trusteeChallenge.id,
          nonce: trusteeChallenge.nonce,
          signatureHex,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setNotice({ text: json.error || "Trustee key proof could not be verified.", type: "error" });
        return;
      }

      setTrusteeChallenge(null);
      setTrusteeProofSignature("");
      setShowEnrollModal(false);
      setNotice({
        text: json.quorumExecutionAvailable === true
          ? `Key possession verified for ${newTrusteeDid}. Persisted quorum controls are ready.`
          : `Key possession verified for ${newTrusteeDid}. Quorum controls are not ready yet (${Number(json.activeTrusteeCount) || 0} of ${Number(json.requiredTrusteeCount) || 0} required active trustees).`,
        type: "success",
      });
      setNewTrusteeDid("");
      setNewTrusteeName("");
      setNewTrusteePubKey("");
      setNewTrusteeEmail("");
      await loadData();
    } catch {
      setNotice({ text: "Network error verifying trustee key possession.", type: "error" });
    } finally {
      setVerifyingTrustee(false);
    }
  };

  const handleIssueTrusteeChallenge = async (consortiumId: string, did: string) => {
    setNewTrusteeDid(did);
    setTrusteeProofSignature("");
    setTrusteeChallenge(null);
    setShowEnrollModal(true);
    try {
      const response = await fetch("/api/agent-passport/consortium-registry", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "prepare_trustee_challenge", consortiumId, did }),
      });
      const json = await response.json();
      if (!response.ok) {
        setNotice({ text: json.error || "A trustee proof challenge could not be issued.", type: "error" });
        return;
      }
      setTrusteeChallenge(json as TrusteePossessionChallenge);
      setNotice({ text: "Sign the exact challenge below with the configured trustee private key.", type: "warn" });
    } catch {
      setNotice({ text: "Network error issuing trustee proof challenge.", type: "error" });
    }
  };

  const handleCopyTrusteeChallenge = async () => {
    if (!trusteeChallenge) return;
    try {
      await navigator.clipboard.writeText(trusteeChallenge.message);
      setNotice({ text: "Challenge text copied. Sign the exact text before its expiry.", type: "success" });
    } catch {
      setNotice({ text: "Clipboard access was unavailable. Select and copy the challenge text manually.", type: "error" });
    }
  };

  const handleRemoveTrusteeDid = async (didToRemove: string) => {
    if (!confirm(`Remove trustee ${didToRemove} from quorum roster?`)) return;

    if (isCreatingNew) {
      setTrusteeDids((prev) => prev.filter((d) => d !== didToRemove));
      return;
    }

    try {
      const res = await fetch("/api/agent-passport/consortium-registry", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "remove_trustee",
          consortiumId: selectedId,
          trusteeDid: didToRemove,
        }),
      });
      if (res.ok) {
        setNotice({ text: `Trustee ${didToRemove} removed from roster.`, type: "success" });
        setTrusteeDids((prev) => prev.filter((d) => d !== didToRemove));
        await loadData();
      } else {
        const err = await res.json();
        setNotice({ text: err.error || "Failed to remove trustee.", type: "error" });
      }
    } catch {
      setNotice({ text: "Network error removing trustee.", type: "error" });
    }
  };

  const applyPreset = (preset: "standard" | "high" | "strict") => {
    if (preset === "standard") {
      setActivationThreshold(2);
      setDeactivationThreshold(2);
      setTotalTrustees(3);
      setDeactivationTimelockSeconds(0);
      setActivationWindowSeconds(3600);
      setDeactivationWindowSeconds(3600);
    } else if (preset === "high") {
      setActivationThreshold(3);
      setDeactivationThreshold(3);
      setTotalTrustees(5);
      setDeactivationTimelockSeconds(1800); // 30 min timelock
      setActivationWindowSeconds(7200);
      setDeactivationWindowSeconds(7200);
    } else if (preset === "strict") {
      setActivationThreshold(4);
      setDeactivationThreshold(5); // even stricter deactivation
      setTotalTrustees(7);
      setDeactivationTimelockSeconds(7200); // 2 hour timelock
      setActivationWindowSeconds(14400);
      setDeactivationWindowSeconds(14400);
    }
  };

  return (
    <section style={{ background: "var(--surface-1)", padding: "1.5rem", borderRadius: "12px", border: "1px solid var(--border-default)", marginTop: "2rem" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "1rem" }}>
        <div>
          <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
            <UsersThree size={22} weight="bold" color="var(--accent)" />
            <h2 style={{ fontSize: "1.2rem", fontWeight: 600, margin: 0 }}>
              Consortium Kill-Switch Governance & M-of-N Quorum Registry
            </h2>
          </div>
          <p style={{ fontSize: "0.85rem", color: "var(--text-secondary)", marginTop: "0.25rem" }}>
            Configure tenant-specific multi-signature activation thresholds, deactivation timelocks, and trustee rosters.
          </p>
        </div>

        <div style={{ display: "flex", gap: "8px" }}>
          <button
            type="button"
            onClick={loadData}
            disabled={loading}
            className="btn btn--secondary"
            style={{ display: "inline-flex", alignItems: "center", gap: "6px", fontSize: "0.85rem" }}
          >
            <ArrowsClockwise size={16} /> Refresh
          </button>
          <button
            type="button"
            onClick={handleStartNew}
            className="btn btn--primary"
            style={{ display: "inline-flex", alignItems: "center", gap: "6px", fontSize: "0.85rem" }}
          >
            <Plus size={16} /> Custom Tenant Policy
          </button>
        </div>
      </div>

      {notice && (
        <div
          style={{
            marginTop: "1rem",
            padding: "0.75rem 1rem",
            borderRadius: "8px",
            fontSize: "0.85rem",
            background:
              notice.type === "success"
                ? "rgba(34, 197, 94, 0.1)"
                : notice.type === "warn"
                ? "rgba(234, 179, 8, 0.1)"
                : "rgba(239, 68, 68, 0.1)",
            border:
              notice.type === "success"
                ? "1px solid rgba(34, 197, 94, 0.3)"
                : notice.type === "warn"
                ? "1px solid rgba(234, 179, 8, 0.3)"
                : "1px solid rgba(239, 68, 68, 0.3)",
            color: notice.type === "success" ? "#4ade80" : notice.type === "warn" ? "#facc15" : "#f87171",
          }}
        >
          {notice.text}
        </div>
      )}

      {/* Preset Pills & Selector */}
      <div style={{ marginTop: "1.5rem", display: "flex", flexWrap: "wrap", alignItems: "center", gap: "10px" }}>
        <span style={{ fontSize: "0.85rem", color: "var(--text-secondary)", fontWeight: 500 }}>Active Configuration:</span>
        <select
          value={isCreatingNew ? "__new__" : selectedId}
          onChange={(e) => {
            if (e.target.value === "__new__") {
              handleStartNew();
            } else {
              const found = policies.find((p) => p.consortiumId === e.target.value);
              if (found) selectPolicy(found);
              else if (globalDefault) selectPolicy(globalDefault);
            }
          }}
          style={{
            padding: "6px 12px",
            borderRadius: "6px",
            background: "var(--surface-2)",
            border: "1px solid var(--border-default)",
            color: "var(--text-primary)",
            fontSize: "0.85rem",
          }}
        >
          {globalDefault && <option value={globalDefault.consortiumId}>Global Default (2-of-3 Symmetric)</option>}
          {policies.map((p) => (
            <option key={p.consortiumId} value={p.consortiumId}>
              {p.name} ({p.consortiumId}) [{p.activationThreshold}-of-{p.totalTrustees}]
            </option>
          ))}
          {isCreatingNew && <option value="__new__">+ [Drafting New Consortium Policy]</option>}
        </select>

        <div style={{ marginLeft: "auto", display: "flex", gap: "6px" }}>
          <span style={{ fontSize: "0.75rem", color: "var(--text-tertiary)", alignSelf: "center" }}>Apply Quorum Presets:</span>
          <button
            type="button"
            onClick={() => applyPreset("standard")}
            style={{ fontSize: "0.75rem", padding: "4px 8px", borderRadius: "4px", background: "var(--surface-2)", border: "1px solid var(--border-default)", color: "var(--text-secondary)", cursor: "pointer" }}
          >
            2-of-3 Baseline
          </button>
          <button
            type="button"
            onClick={() => applyPreset("high")}
            style={{ fontSize: "0.75rem", padding: "4px 8px", borderRadius: "4px", background: "var(--surface-2)", border: "1px solid var(--border-default)", color: "var(--text-secondary)", cursor: "pointer" }}
          >
            3-of-5 Enterprise (30m Timelock)
          </button>
          <button
            type="button"
            onClick={() => applyPreset("strict")}
            style={{ fontSize: "0.75rem", padding: "4px 8px", borderRadius: "4px", background: "var(--surface-2)", border: "1px solid var(--border-default)", color: "var(--text-secondary)", cursor: "pointer" }}
          >
            4-of-7 Consortium (2h Timelock)
          </button>
        </div>
      </div>

      {/* Main Configuration Card */}
      <div style={{ marginTop: "1.25rem", display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(320px, 1fr))", gap: "1.25rem" }}>
        {/* Left Column: Quorum Parameters */}
        <div style={{ background: "var(--surface-2)", padding: "1.25rem", borderRadius: "10px", border: "1px solid var(--border-default)" }}>
          <h3 style={{ fontSize: "0.95rem", fontWeight: 650, marginBottom: "1rem", display: "flex", alignItems: "center", gap: "6px" }}>
            <Lock size={18} /> Quorum Multi-Signature Parameters
          </h3>

          <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
            {isCreatingNew && (
              <div>
                <label style={{ fontSize: "0.8rem", color: "var(--text-secondary)", display: "block", marginBottom: "4px" }}>
                  Tenant / Consortium Identifier (e.g. consortium-acme)
                </label>
                <input
                  type="text"
                  value={newConsortiumId}
                  onChange={(e) => setNewConsortiumId(e.target.value)}
                  placeholder="consortium-healthcare-alpha"
                  style={{ width: "100%", padding: "8px", borderRadius: "6px", background: "var(--surface-1)", border: "1px solid var(--border-default)", color: "var(--text-primary)", fontSize: "0.85rem" }}
                />
              </div>
            )}

            <div>
              <label style={{ fontSize: "0.8rem", color: "var(--text-secondary)", display: "block", marginBottom: "4px" }}>
                Policy Friendly Name
              </label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Enterprise Alpha Security Quorum"
                style={{ width: "100%", padding: "8px", borderRadius: "6px", background: "var(--surface-1)", border: "1px solid var(--border-default)", color: "var(--text-primary)", fontSize: "0.85rem" }}
              />
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: "8px" }}>
              <div>
                <label style={{ fontSize: "0.75rem", color: "var(--text-secondary)", display: "block", marginBottom: "4px" }}>
                  Freeze Quorum (M)
                </label>
                <input
                  type="number"
                  min="1"
                  max="20"
                  value={activationThreshold}
                  onChange={(e) => setActivationThreshold(parseInt(e.target.value) || 1)}
                  style={{ width: "100%", padding: "8px", borderRadius: "6px", background: "var(--surface-1)", border: "1px solid var(--border-default)", color: "var(--text-primary)", fontSize: "0.85rem" }}
                />
              </div>
              <div>
                <label style={{ fontSize: "0.75rem", color: "var(--text-secondary)", display: "block", marginBottom: "4px" }}>
                  Unfreeze Quorum
                </label>
                <input
                  type="number"
                  min="1"
                  max="20"
                  value={deactivationThreshold}
                  onChange={(e) => setDeactivationThreshold(parseInt(e.target.value) || 1)}
                  style={{ width: "100%", padding: "8px", borderRadius: "6px", background: "var(--surface-1)", border: "1px solid var(--border-default)", color: "var(--text-primary)", fontSize: "0.85rem" }}
                />
              </div>
              <div>
                <label style={{ fontSize: "0.75rem", color: "var(--text-secondary)", display: "block", marginBottom: "4px" }}>
                  Total Pool (N)
                </label>
                <input
                  type="number"
                  min="1"
                  max="20"
                  value={totalTrustees}
                  onChange={(e) => setTotalTrustees(parseInt(e.target.value) || 1)}
                  style={{ width: "100%", padding: "8px", borderRadius: "6px", background: "var(--surface-1)", border: "1px solid var(--border-default)", color: "var(--text-primary)", fontSize: "0.85rem" }}
                />
              </div>
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "8px" }}>
              <div>
                <label style={{ fontSize: "0.75rem", color: "var(--text-secondary)", display: "block", marginBottom: "4px" }}>
                  Freeze Window (sec)
                </label>
                <input
                  type="number"
                  min="60"
                  max="86400"
                  value={activationWindowSeconds}
                  onChange={(e) => setActivationWindowSeconds(parseInt(e.target.value) || 3600)}
                  style={{ width: "100%", padding: "8px", borderRadius: "6px", background: "var(--surface-1)", border: "1px solid var(--border-default)", color: "var(--text-primary)", fontSize: "0.85rem" }}
                />
                <span style={{ fontSize: "0.7rem", color: "var(--text-tertiary)" }}>({Math.round(activationWindowSeconds / 60)} min)</span>
              </div>
              <div>
                <label style={{ fontSize: "0.75rem", color: "var(--text-secondary)", display: "block", marginBottom: "4px" }}>
                  Unfreeze Timelock (sec)
                </label>
                <input
                  type="number"
                  min="0"
                  max="604800"
                  value={deactivationTimelockSeconds}
                  onChange={(e) => setDeactivationTimelockSeconds(parseInt(e.target.value) || 0)}
                  style={{ width: "100%", padding: "8px", borderRadius: "6px", background: "var(--surface-1)", border: "1px solid var(--border-default)", color: "var(--text-primary)", fontSize: "0.85rem" }}
                />
                <span style={{ fontSize: "0.7rem", color: "var(--text-tertiary)" }}>({Math.round(deactivationTimelockSeconds / 60)} min delay)</span>
              </div>
            </div>

            {/* Hardware Signer Mandate Toggle */}
            <div style={{ marginTop: "4px", padding: "10px", background: "var(--surface-1)", borderRadius: "8px", border: "1px solid var(--border-default)" }}>
              <label style={{ display: "flex", alignItems: "center", gap: "8px", fontSize: "0.85rem", cursor: "pointer", fontWeight: 600 }}>
                <input
                  type="checkbox"
                  checked={requireHardwareSigners}
                  onChange={(e) => setRequireHardwareSigners(e.target.checked)}
                />
                Require Verified Hardware Backing (currently unavailable)
              </label>
              <p style={{ fontSize: "0.75rem", color: "var(--text-secondary)", margin: "4px 0 0 22px", lineHeight: 1.4 }}>
                The runtime cannot verify WebAuthn enrollment attestation or cloud-provider HSM evidence. Enabling this rejects all current signer proofs until those integrations are implemented.
              </p>
            </div>

            {/* Post-Quantum Cryptography (FIPS 204 ML-DSA) Mandate Toggle */}
            <div style={{ marginTop: "4px", padding: "10px", background: "var(--surface-1)", borderRadius: "8px", border: "1px solid var(--border-default)" }}>
              <label style={{ display: "flex", alignItems: "center", gap: "8px", fontSize: "0.85rem", cursor: "pointer", fontWeight: 600 }}>
                <input
                  type="checkbox"
                  checked={requireQuantumResistance}
                  onChange={(e) => {
                    setRequireQuantumResistance(e.target.checked);
                    if (e.target.checked && quantumPosture === "CLASSICAL") {
                      setQuantumPosture("HYBRID_TRANSITIONAL");
                    }
                  }}
                />
                Mandate Post-Quantum Cryptography (NIST FIPS 204 ML-DSA)
              </label>
              <p style={{ fontSize: "0.75rem", color: "var(--text-secondary)", margin: "4px 0 6px 22px", lineHeight: 1.4 }}>
                Shor's Algorithm Defense: Requires lattice-based digital signatures (ML-DSA / Crystals-Dilithium) or composite hybrid dual-signatures.
              </p>
              {requireQuantumResistance && (
                <div style={{ marginLeft: "22px", display: "flex", alignItems: "center", gap: "8px" }}>
                  <label style={{ fontSize: "0.75rem", color: "var(--text-secondary)" }}>Posture Level:</label>
                  <select
                    value={quantumPosture}
                    onChange={(e) => setQuantumPosture(e.target.value as any)}
                    style={{ padding: "4px 8px", borderRadius: "4px", fontSize: "0.75rem", background: "var(--surface-2)", color: "var(--text-primary)", border: "1px solid var(--border-default)" }}
                  >
                    <option value="HYBRID_TRANSITIONAL">HYBRID_TRANSITIONAL (Dual: Classical + ML-DSA)</option>
                    <option value="POST_QUANTUM_STRICT">POST_QUANTUM_STRICT (Pure NIST ML-DSA Lattice)</option>
                  </select>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Right Column: Trustee Roster & Enrollment */}
        <div style={{ background: "var(--surface-2)", padding: "1.25rem", borderRadius: "10px", border: "1px solid var(--border-default)" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "0.75rem" }}>
            <h3 style={{ fontSize: "0.95rem", fontWeight: 650, margin: 0, display: "flex", alignItems: "center", gap: "6px" }}>
              <UsersThree size={18} /> Configured Trustee Roster ({verifiedTrusteeCount} verified / {trusteeDids.length} configured; {totalTrustees} required)
            </h3>
            <button
              type="button"
              onClick={() => setShowEnrollModal(true)}
              className="btn btn--secondary"
              style={{ fontSize: "0.75rem", padding: "4px 8px" }}
            >
              + Configure Trustee Key
            </button>
          </div>

          <div style={{ maxHeight: "200px", overflowY: "auto", display: "flex", flexDirection: "column", gap: "6px" }}>
            {trusteeDids.length === 0 ? (
              <div style={{ fontSize: "0.8rem", color: "var(--text-tertiary)", padding: "1rem", textAlign: "center", background: "var(--surface-1)", borderRadius: "6px" }}>
                No trustee keys are configured for this policy. Proof of possession is required before a key counts as a signer.
              </div>
            ) : (
              trusteeDids.map((did) => (
                <div
                  key={did}
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    background: "var(--surface-1)",
                    padding: "6px 10px",
                    borderRadius: "6px",
                    fontSize: "0.8rem",
                  }}
                >
                  <span style={{ fontFamily: "monospace", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", maxWidth: "260px" }}>
                    {did}
                  </span>
                  <span style={{ fontSize: "0.7rem", color: trusteeStates[did]?.status === "ACTIVE" ? "#4ade80" : "#facc15" }}>
                    {trusteeStates[did]?.status === "ACTIVE"
                      ? "Key possession verified"
                      : trusteeStates[did]?.status === "PENDING_VERIFICATION"
                        ? "Pending key proof"
                        : trusteeStates[did]?.status ?? "Status unavailable"}
                  </span>
                  {trusteeStates[did]?.status === "PENDING_VERIFICATION" && !isCreatingNew && (
                    <button
                      type="button"
                      onClick={() => void handleIssueTrusteeChallenge(selectedId, did)}
                      className="btn btn--secondary"
                      style={{ fontSize: "0.7rem", padding: "3px 6px" }}
                    >
                      Verify key
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => handleRemoveTrusteeDid(did)}
                    style={{ background: "transparent", border: "none", color: "#f87171", cursor: "pointer", padding: "2px" }}
                    title="Remove from roster"
                  >
                    <Trash size={14} />
                  </button>
                </div>
              ))
            )}
          </div>

          {/* Validation Feedback */}
          <div style={{ marginTop: "1rem" }}>
            {validation.errors.map((e, idx) => (
              <div
                key={idx}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "6px",
                  fontSize: "0.75rem",
                  color: "#f87171",
                  background: "rgba(239, 68, 68, 0.1)",
                  padding: "4px 8px",
                  borderRadius: "4px",
                  marginBottom: "4px",
                }}
              >
                <Warning size={14} /> {e}
              </div>
            ))}

            {validation.warnings.map((w, idx) => (
              <div
                key={idx}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "6px",
                  fontSize: "0.75rem",
                  color: "#facc15",
                  background: "rgba(234, 179, 8, 0.1)",
                  padding: "4px 8px",
                  borderRadius: "4px",
                  marginBottom: "4px",
                }}
              >
                <Info size={14} /> {w}
              </div>
            ))}

            {validation.valid && validation.warnings.length === 0 && (
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "6px",
                  fontSize: "0.75rem",
                  color: "#4ade80",
                  background: "rgba(34, 197, 94, 0.1)",
                  padding: "4px 8px",
                  borderRadius: "4px",
                }}
              >
                <CheckCircle size={14} /> Policy values are structurally valid. {quorumReadiness?.available
                  ? "Persisted quorum controls are ready."
                  : quorumReadiness
                    ? `Quorum is not ready: ${quorumReadiness.activeTrusteeCount} of ${quorumReadiness.requiredTrusteeCount} required active trustees; status: ${quorumReadiness.reason}.`
                    : "Checking persisted trustee and storage readiness…"}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Action Footer */}
      <div style={{ marginTop: "1.25rem", display: "flex", justifyContent: "flex-end", gap: "10px" }}>
        {!isCreatingNew && selectedId !== "__global__" && (
          <button
            type="button"
            onClick={handleRevertDefaults}
            disabled={saving}
            className="btn btn--secondary"
            style={{ color: "#f87171", borderColor: "rgba(239, 68, 68, 0.3)", fontSize: "0.85rem" }}
          >
            Revert to Global Defaults
          </button>
        )}

        <button
          type="button"
          onClick={handleSavePolicy}
          disabled={saving || !validation.valid}
          className="btn btn--primary"
          style={{ display: "inline-flex", alignItems: "center", gap: "6px", fontSize: "0.85rem" }}
        >
          <ShieldCheck size={18} /> {saving ? "Saving Policy..." : isCreatingNew ? "Create Consortium Policy" : "Save Quorum Changes"}
        </button>
      </div>

      {/* Enroll Trustee Modal / Drawer */}
      {showEnrollModal && (
        <div
          style={{
            position: "fixed",
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            background: "rgba(0, 0, 0, 0.7)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            zIndex: 1000,
            padding: "1rem",
          }}
        >
          <div
            style={{
              background: "var(--surface-1)",
              borderRadius: "12px",
              padding: "1.5rem",
              width: "100%",
              maxWidth: "500px",
              border: "1px solid var(--border-default)",
            }}
          >
            <h3 style={{ fontSize: "1.1rem", fontWeight: 600, margin: 0, marginBottom: "0.5rem" }}>
              Configure Trustee Key
            </h3>
            <p style={{ fontSize: "0.8rem", color: "var(--text-secondary)", marginBottom: "1rem" }}>
              Store an admin-attested Ed25519 public key. The trustee remains pending until they prove possession. Quorum readiness updates from the persisted policy, verified trustee roster, and governance storage.
            </p>

            <form onSubmit={handleEnrollTrustee} style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
              <div>
                <label style={{ fontSize: "0.75rem", color: "var(--text-secondary)", display: "block", marginBottom: "4px" }}>
                  Trustee DID (e.g. did:web:enterprise.com:trustee-1)
                </label>
                <input
                  type="text"
                  required
                  value={newTrusteeDid}
                  onChange={(e) => setNewTrusteeDid(e.target.value)}
                  placeholder="did:web:security.acme.corp:director"
                  style={{ width: "100%", padding: "8px", borderRadius: "6px", background: "var(--surface-2)", border: "1px solid var(--border-default)", color: "var(--text-primary)", fontSize: "0.85rem" }}
                />
              </div>

              <div>
                <label style={{ fontSize: "0.75rem", color: "var(--text-secondary)", display: "block", marginBottom: "4px" }}>
                  Trustee Name & Title
                </label>
                <input
                  type="text"
                  required
                  value={newTrusteeName}
                  onChange={(e) => setNewTrusteeName(e.target.value)}
                  placeholder="Jane Doe (Chief Information Security Officer)"
                  style={{ width: "100%", padding: "8px", borderRadius: "6px", background: "var(--surface-2)", border: "1px solid var(--border-default)", color: "var(--text-primary)", fontSize: "0.85rem" }}
                />
              </div>

              <div>
                <label style={{ fontSize: "0.75rem", color: "var(--text-secondary)", display: "block", marginBottom: "4px" }}>
                  Governance Role
                </label>
                <input
                  type="text"
                  value={newTrusteeRole}
                  onChange={(e) => setNewTrusteeRole(e.target.value)}
                  placeholder="Security Lead / Compliance Officer"
                  style={{ width: "100%", padding: "8px", borderRadius: "6px", background: "var(--surface-2)", border: "1px solid var(--border-default)", color: "var(--text-primary)", fontSize: "0.85rem" }}
                />
              </div>

              <div>
                <label style={{ fontSize: "0.75rem", color: "var(--text-secondary)", display: "block", marginBottom: "4px" }}>
                  Trustee Alert Email (Used for Inngest Quorum Paging)
                </label>
                <input
                  type="email"
                  value={newTrusteeEmail}
                  onChange={(e) => setNewTrusteeEmail(e.target.value)}
                  placeholder="ciso@enterprise.com"
                  style={{ width: "100%", padding: "8px", borderRadius: "6px", background: "var(--surface-2)", border: "1px solid var(--border-default)", color: "var(--text-primary)", fontSize: "0.85rem" }}
                />
              </div>

              <div>
                <label style={{ fontSize: "0.75rem", color: "var(--text-secondary)", display: "block", marginBottom: "4px" }}>
                  Ed25519 Public Key Hex (32 bytes / 64 hex characters)
                </label>
                <input
                  type="text"
                  required
                  value={newTrusteePubKey}
                  onChange={(e) => setNewTrusteePubKey(e.target.value)}
                  placeholder="64 hexadecimal characters"
                  style={{ width: "100%", padding: "8px", borderRadius: "6px", background: "var(--surface-2)", border: "1px solid var(--border-default)", color: "var(--text-primary)", fontSize: "0.8rem", fontFamily: "monospace" }}
                />
              </div>

              {trusteeChallenge && (
                <div style={{ border: "1px solid var(--border-default)", borderRadius: "8px", padding: "12px", background: "var(--surface-2)" }}>
                  <strong style={{ fontSize: "0.8rem" }}>Proof of possession challenge</strong>
                  <p style={{ fontSize: "0.75rem", color: "var(--text-secondary)", margin: "6px 0" }}>
                    Ask the trustee to sign this exact message with the private key matching the configured public key. Expires {new Date(trusteeChallenge.expiresAt * 1000).toLocaleString()}.
                  </p>
                  <textarea
                    readOnly
                    value={trusteeChallenge.message}
                    aria-label="Trustee proof of possession message"
                    rows={5}
                    style={{ width: "100%", resize: "vertical", padding: "8px", borderRadius: "6px", background: "var(--surface-1)", border: "1px solid var(--border-default)", color: "var(--text-primary)", fontSize: "0.72rem", fontFamily: "monospace" }}
                  />
                  <button type="button" onClick={() => void handleCopyTrusteeChallenge()} className="btn btn--secondary" style={{ marginTop: "6px", fontSize: "0.75rem" }}>
                    Copy exact challenge text
                  </button>
                  <label style={{ display: "block", fontSize: "0.75rem", color: "var(--text-secondary)", marginTop: "10px", marginBottom: "4px" }}>
                    Trustee Ed25519 signature (128 hexadecimal characters)
                  </label>
                  <input
                    type="text"
                    value={trusteeProofSignature}
                    onChange={(event) => setTrusteeProofSignature(event.target.value)}
                    placeholder="64-byte signature in hex"
                    maxLength={128}
                    autoComplete="off"
                    style={{ width: "100%", padding: "8px", borderRadius: "6px", background: "var(--surface-1)", border: "1px solid var(--border-default)", color: "var(--text-primary)", fontSize: "0.8rem", fontFamily: "monospace" }}
                  />
                  <button
                    type="button"
                    onClick={() => void handleVerifyTrusteePossession()}
                    disabled={verifyingTrustee || enrolling}
                    className="btn btn--primary"
                    style={{ marginTop: "8px", fontSize: "0.8rem" }}
                  >
                    {verifyingTrustee ? "Verifying key proof..." : "Verify key possession"}
                  </button>
                </div>
              )}

              <div style={{ display: "flex", justifyContent: "flex-end", gap: "8px", marginTop: "10px" }}>
                <button
                  type="button"
                  onClick={() => setShowEnrollModal(false)}
                  className="btn btn--secondary"
                  style={{ fontSize: "0.85rem" }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={enrolling || verifyingTrustee || !!trusteeChallenge}
                  className="btn btn--primary"
                  style={{ fontSize: "0.85rem" }}
                >
                  {enrolling ? "Saving key..." : "Store key configuration"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </section>
  );
}
