"use client";

import { useRef, useState } from "react";
import { CheckCircle, XCircle, ArrowClockwise, ShieldCheck, WarningCircle } from "@phosphor-icons/react";

export function ConnectorCredentialForm({
  slug,
  name,
  authType,
  connected: initialConnected,
}: {
  slug: string;
  name: string;
  authType: string;
  connected: boolean;
}) {
  const [secret, setSecret] = useState("");
  const [connected, setConnected] = useState(initialConnected);
  const [status, setStatus] = useState(
    initialConnected ? "A credential is stored and encrypted." : ""
  );
  const [testResult, setTestResult] = useState<{
    state: "provider_verified" | "format_validated" | "failed";
    message?: string;
    testedAt?: string;
  } | null>(null);
  const [pending, setPending] = useState(false);
  const [testing, setTesting] = useState(false);
  const pendingRef = useRef(false);
  const testingRef = useRef(false);

  if (authType === "oauth2") {
    return (
      <p className="workflow-builder__confirmation">
        {name} needs a provider OAuth app before it can be connected. No credentials are collected here.
      </p>
    );
  }

  async function connect() {
    if (pendingRef.current || testingRef.current) return;
    pendingRef.current = true;
    setPending(true);
    setStatus("");
    setTestResult(null);
    try {
      const response = await fetch(`/api/connectors/${slug}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ secret }),
      });
      const data = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(data.error ?? "Unable to connect");
      setSecret("");
      setConnected(true);
      setStatus("Credential stored securely with AES-256-GCM encryption.");
      // Automatically test connection upon saving
      await runTest(true);
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Unable to connect");
    } finally {
      pendingRef.current = false;
      setPending(false);
    }
  }

  async function runTest(allowPendingCredentialSave = false) {
    if (testingRef.current || (pendingRef.current && !allowPendingCredentialSave)) return;
    testingRef.current = true;
    setTesting(true);
    setTestResult(null);
    try {
      const res = await fetch(`/api/connectors/${slug}/test`, { method: "POST" });
      const data = (await res.json()) as {
        success?: boolean;
        verificationLevel?: "provider_verified" | "format_validated";
        message?: string;
        testedAt?: string;
        error?: string;
      };

      if (!res.ok || !data.success) {
        setTestResult({
          state: "failed",
          message: data.error || "Connection test failed.",
        });
      } else {
        setTestResult({
          state: data.verificationLevel === "provider_verified" ? "provider_verified" : "format_validated",
          message: data.message || (data.verificationLevel === "provider_verified"
            ? "Provider credential check succeeded."
            : "Credential format checked; provider connection was not tested."),
          testedAt: data.testedAt,
        });
      }
    } catch (err) {
      setTestResult({
        state: "failed",
        message: err instanceof Error ? err.message : "Connection test timed out.",
      });
    } finally {
      testingRef.current = false;
      setTesting(false);
    }
  }

  async function disconnect() {
    if (pendingRef.current || testingRef.current || !window.confirm("Revoke this connector credential? The encrypted value will remain recorded with a revoked status.")) return;
    pendingRef.current = true;
    setPending(true);
    setStatus("");
    setTestResult(null);
    try {
      const response = await fetch(`/api/connectors/${slug}`, { method: "DELETE" });
      const data = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(data.error ?? "Unable to revoke connector credential");
      setConnected(false);
      setSecret("");
      setStatus("Credential access revoked. Its encrypted record is retained with a revoked status.");
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Unable to revoke connector credential");
    } finally {
      pendingRef.current = false;
      setPending(false);
    }
  }

  return (
    <div className="card" aria-busy={pending || testing} style={{ maxWidth: 620 }}>
      <div style={{ display: "flex", alignItems: "center", gap: "var(--space-2)", marginBottom: "var(--space-2)" }}>
        <ShieldCheck size={24} weight="duotone" color="var(--accent, #e8601f)" />
        <h2 style={{ fontSize: "var(--text-xl)", margin: 0 }}>Connect {name}</h2>
      </div>

      <p style={{ color: "var(--text-secondary)", fontSize: "var(--text-sm)", marginBottom: "var(--space-6)" }}>
        Your {authType === "connection_string" ? "connection string" : "API key"} is encrypted with AES-256-GCM before storage.
        Saving triggers a test where a provider probe exists. Some connectors receive format validation only; the result identifies which check ran.
      </p>

      <label className="label" htmlFor="connector-secret">
        {authType === "connection_string" ? "Connection string" : "API key"}
      </label>
      <input
        id="connector-secret"
        className="input"
        type="password"
        autoComplete="off"
        disabled={pending || testing}
        value={secret}
        placeholder={connected ? "•••••••••••••••• (saved)" : "Paste key or credential"}
        onChange={(event) => setSecret(event.target.value)}
      />

      <div style={{ display: "flex", alignItems: "center", gap: "var(--space-3)", marginTop: "var(--space-4)", flexWrap: "wrap" }}>
        <button
          type="button"
          className="btn btn--primary"
          disabled={pending || testing || !secret.trim()}
          onClick={() => void connect()}
        >
          {pending ? "Encrypting…" : connected ? "Replace saved credential" : "Save encrypted credential"}
        </button>

        {connected && (
          <>
            <button
              type="button"
              className="btn btn--secondary"
              disabled={pending || testing}
              aria-busy={testing}
              onClick={() => void runTest()}
              style={{ display: "inline-flex", alignItems: "center", gap: 6 }}
            >
              <ArrowClockwise size={14} className={testing ? "animate-spin" : ""} />
              {testing ? "Testing…" : "Test Connection"}
            </button>
            <button type="button" className="btn btn--ghost" disabled={pending || testing} onClick={() => void disconnect()}>
              Revoke Credential
            </button>
          </>
        )}
      </div>

      {status && (
        <div role="status" aria-live="polite" style={{ marginTop: "var(--space-3)", color: "var(--text-secondary)", fontSize: "var(--text-sm)" }}>
          {status}
        </div>
      )}

      {testResult && (
        <div
          role={testResult.state === "failed" ? "alert" : "status"}
          aria-live={testResult.state === "failed" ? "assertive" : "polite"}
          style={{
            marginTop: "var(--space-3)",
            padding: "var(--space-3) var(--space-4)",
            borderRadius: "var(--radius-md, 8px)",
            fontSize: "var(--text-sm)",
            display: "flex",
            alignItems: "center",
            gap: "var(--space-2)",
            background: testResult.state === "provider_verified" ? "rgba(34, 197, 94, 0.1)" : testResult.state === "format_validated" ? "rgba(234, 179, 8, 0.1)" : "rgba(239, 68, 68, 0.1)",
            border: `1px solid ${testResult.state === "provider_verified" ? "rgba(34, 197, 94, 0.25)" : testResult.state === "format_validated" ? "rgba(234, 179, 8, 0.25)" : "rgba(239, 68, 68, 0.25)"}`,
            color: testResult.state === "provider_verified" ? "#22c55e" : testResult.state === "format_validated" ? "#a16207" : "#ef4444",
          }}
        >
          {testResult.state === "provider_verified" ? (
            <CheckCircle size={18} weight="fill" />
          ) : testResult.state === "format_validated" ? (
            <WarningCircle size={18} weight="fill" />
          ) : (
            <XCircle size={18} weight="fill" />
          )}
          <span>{testResult.message}</span>
        </div>
      )}
    </div>
  );
}
