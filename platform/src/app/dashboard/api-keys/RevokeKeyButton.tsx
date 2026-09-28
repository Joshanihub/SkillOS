"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { WarningCircle } from "@phosphor-icons/react";

interface RevokeKeyButtonProps {
  keyId: string;
  keyName: string;
}

/**
 * Confirms a credential revocation before making the authenticated API request.
 * Failure modes: network and service errors are shown inline; the key remains
 * listed until the server returns success and the route refreshes.
 */
export function RevokeKeyButton({ keyId, keyName }: RevokeKeyButtonProps) {
  const router = useRouter();
  const [isConfirming, setIsConfirming] = useState(false);
  const [isRevoking, setIsRevoking] = useState(false);
  const isLoading = isRevoking;
  const [error, setError] = useState<string | null>(null);

  const revokeKey = async (): Promise<void> => {
    setError(null);
    setIsRevoking(true);
    try {
      const response = await fetch("/api/keys/revoke", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ keyId }),
      });
      const payload = await response.json().catch(() => ({})) as { error?: string };
      if (!response.ok) throw new Error(payload.error ?? "Key revocation failed.");
      router.refresh();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Key revocation failed.");
      setIsRevoking(false);
    }
  };

  if (isConfirming) {
    return (
      <div style={{ minWidth: 200 }}>
        <p style={{ display: "flex", alignItems: "center", gap: "var(--space-1)", marginBottom: "var(--space-2)", color: "var(--red)", fontSize: "var(--text-xs)", fontWeight: 600 }}>
          <WarningCircle size={15} weight="fill" aria-hidden="true" /> Revoke {keyName}?
        </p>
        <div style={{ display: "flex", gap: "var(--space-2)", alignItems: "center" }}>
          <button type="button" className="btn btn--ghost btn--sm" onClick={() => { setIsConfirming(false); setError(null); }} disabled={isRevoking}>Cancel</button>
          <button type="button" className="btn btn--secondary btn--sm" onClick={() => void revokeKey()} disabled={isRevoking} style={{ color: "var(--red)" }}>
            {isRevoking ? "Revoking…" : "Confirm revoke"}
          </button>
        </div>
        {error && <p role="alert" style={{ marginTop: "var(--space-2)", color: "var(--red)", fontSize: "var(--text-xs)" }}>{error}</p>}
      </div>
    );
  }

  return (
    <button
      type="button"
      className="btn btn--ghost btn--sm"
      id={`revoke-key-${keyId}`}
      onClick={() => setIsConfirming(true)}
      style={{ color: "var(--red)", fontSize: "var(--text-xs)" }}
    >
      Revoke
    </button>
  );
}
