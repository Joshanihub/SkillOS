"use client";

import { useState } from "react";

export function ConnectorCredentialForm({ slug, name, authType, connected }: { slug: string; name: string; authType: string; connected: boolean }) {
  const [secret, setSecret] = useState("");
  const [status, setStatus] = useState(connected ? "A credential is stored. It has not been connection-tested." : "");
  const [pending, setPending] = useState(false);

  if (authType === "oauth2") {
    return <p className="workflow-builder__confirmation">{name} needs a provider OAuth app before it can be connected. No credentials are collected here.</p>;
  }

  async function connect() {
    setPending(true);
    setStatus("");
    try {
      const response = await fetch(`/api/connectors/${slug}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ secret }) });
      const data = await response.json() as { error?: string };
      if (!response.ok) throw new Error(data.error ?? "Unable to connect");
      setSecret("");
      setStatus("Credential stored securely. It is encrypted and never shown again; connection testing is not available yet.");
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Unable to connect");
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="card" style={{ maxWidth: 620 }}>
      <h2 style={{ fontSize: "var(--text-xl)", marginBottom: "var(--space-2)" }}>Connect {name}</h2>
      <p style={{ color: "var(--text-secondary)", fontSize: "var(--text-sm)", marginBottom: "var(--space-6)" }}>Your {authType === "connection_string" ? "connection string" : "API key"} is encrypted with AES-256-GCM before it is stored. Saving a credential does not test the provider or execute an action.</p>
      <label className="label" htmlFor="connector-secret">{authType === "connection_string" ? "Connection string" : "API key"}</label>
      <input id="connector-secret" className="input" type="password" autoComplete="off" value={secret} onChange={(event) => setSecret(event.target.value)} />
      <div style={{ display: "flex", alignItems: "center", gap: "var(--space-3)", marginTop: "var(--space-4)", flexWrap: "wrap" }}>
        <button type="button" className="btn btn--primary" disabled={pending || !secret.trim()} onClick={() => void connect()}>{pending ? "Encrypting…" : connected ? "Replace saved credential" : "Save encrypted credential"}</button>
        {status && <span role="status" style={{ color: "var(--text-secondary)", fontSize: "var(--text-sm)" }}>{status}</span>}
      </div>
    </div>
  );
}
