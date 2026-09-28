/**
 * dashboard/api-keys/CreateKeyForm.tsx
 * Client component — handles the "Create API Key" form with real POST to /api/keys
 */
"use client";

import { useState, useRef } from "react";
import { CheckCircle, Copy, WarningCircle } from "@phosphor-icons/react";
import { useRouter } from "next/navigation";

type Scope = "read_only" | "full";

interface CreatedKey {
  keyId:     string;
  name:      string;
  plaintext: string; // shown once only
}

export function CreateKeyForm() {
  const [name,    setName]    = useState("");
  const [scope,   setScope]   = useState<Scope>("full");
  const [expires, setExpires] = useState<string>(""); // "" = never
  const [loading, setLoading] = useState(false);
  const [error,   setError]   = useState<string | null>(null);
  const [created, setCreated] = useState<CreatedKey | null>(null);
  const plaintextRef = useRef<HTMLInputElement>(null);
  const router = useRouter();

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);

    try {
      const res = await fetch("/api/keys", {
        method:  "POST",
        headers: { "Content-Type": "application/json" },
        body:    JSON.stringify({ name: name.trim(), scope, expiresAt: expires || null }),
      });

      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error ?? `Failed: ${res.status}`);
      }

      const data = await res.json();
      setCreated({ keyId: data.id, name: data.name, plaintext: data.plaintext });
      setName("");
      setScope("full");
      setExpires("");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unknown error");
    } finally {
      setLoading(false);
    }
  }

  function copyKey() {
    if (!created) return;
    navigator.clipboard.writeText(created.plaintext).catch(() => {
      plaintextRef.current?.select();
      document.execCommand("copy");
    });
  }

  if (created) {
    return (
      <div>
        <div style={{ display: "flex", alignItems: "center", gap: "var(--space-3)", marginBottom: "var(--space-4)" }}>
          <CheckCircle size={18} weight="fill" color="var(--green)" aria-hidden="true" />
          <strong style={{ color: "var(--text-primary)" }}>Key created: {created.name}</strong>
        </div>

        <div style={{ background: "var(--surface-0)", border: "2px solid var(--amber)", borderRadius: "var(--radius-md)", padding: "var(--space-4)", marginBottom: "var(--space-4)" }}>
          <p style={{ fontSize: "var(--text-xs)", color: "var(--amber)", fontWeight: 700, marginBottom: "var(--space-3)", display: "flex", alignItems: "center", gap: "var(--space-2)" }}>
            <WarningCircle size={16} weight="fill" aria-hidden="true" /> Copy this key now — it will never be shown again
          </p>
          <div style={{ display: "flex", gap: "var(--space-3)", alignItems: "center" }}>
            <input
              ref={plaintextRef}
              readOnly
              value={created.plaintext}
              style={{
                flex: 1, fontFamily: "var(--font-mono)", fontSize: "var(--text-sm)",
                background: "var(--surface-1)", border: "1px solid var(--surface-3)",
                borderRadius: "var(--radius-sm)", padding: "var(--space-2) var(--space-3)",
                color: "var(--text-primary)",
              }}
              id="new-api-key-plaintext"
            />
            <button
              type="button"
              onClick={copyKey}
              className="btn btn--primary btn--sm"
              id="copy-new-api-key-btn"
            >
              <Copy size={15} aria-hidden="true" /> Copy
            </button>
          </div>
        </div>

        <button
          type="button"
          onClick={() => { setCreated(null); router.refresh(); }}
          className="btn btn--secondary btn--sm"
          id="create-another-key-btn"
        >
          Create another key
        </button>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} style={{ display: "flex", flexDirection: "column", gap: "var(--space-4)" }}>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-[minmax(0,1fr)_160px_180px]" style={{ alignItems: "end" }}>
        <div>
          <label htmlFor="key-name" style={{ fontSize: "var(--text-sm)", fontWeight: 600, display: "block", marginBottom: "var(--space-2)" }}>
            Key name
          </label>
          <input
            id="key-name"
            type="text"
            value={name}
            onChange={e => setName(e.target.value)}
            placeholder="e.g. Claude Desktop, VS Code"
            required
            maxLength={64}
            style={{
              width: "100%", padding: "var(--space-3) var(--space-4)",
              background: "var(--surface-0)", border: "1px solid var(--surface-3)",
              borderRadius: "var(--radius-md)", color: "var(--text-primary)",
              fontSize: "var(--text-sm)", fontFamily: "inherit",
            }}
          />
        </div>

        <div>
          <label htmlFor="key-scope" style={{ fontSize: "var(--text-sm)", fontWeight: 600, display: "block", marginBottom: "var(--space-2)" }}>
            Scope
          </label>
          <select
            id="key-scope"
            value={scope}
            onChange={e => setScope(e.target.value as Scope)}
            style={{
              width: "100%", padding: "var(--space-3) var(--space-4)",
              background: "var(--surface-0)", border: "1px solid var(--surface-3)",
              borderRadius: "var(--radius-md)", color: "var(--text-primary)",
              fontSize: "var(--text-sm)", fontFamily: "inherit",
            }}
          >
            <option value="full">Full access</option>
            <option value="read_only">Read only</option>
          </select>
        </div>

        <div>
          <label htmlFor="key-expires" style={{ fontSize: "var(--text-sm)", fontWeight: 600, display: "block", marginBottom: "var(--space-2)" }}>
            Expires
          </label>
          <select
            id="key-expires"
            value={expires}
            onChange={e => setExpires(e.target.value)}
            style={{
              width: "100%", padding: "var(--space-3) var(--space-4)",
              background: "var(--surface-0)", border: "1px solid var(--surface-3)",
              borderRadius: "var(--radius-md)", color: "var(--text-primary)",
              fontSize: "var(--text-sm)", fontFamily: "inherit",
            }}
          >
            <option value="">Never</option>
            <option value="30d">30 days</option>
            <option value="90d">90 days</option>
            <option value="365d">1 year</option>
          </select>
        </div>
      </div>

      {error && (
        <p style={{ fontSize: "var(--text-sm)", color: "var(--red)", margin: 0 }}>
          Error: {error}
        </p>
      )}

      <div>
        <button
          type="submit"
          disabled={loading || !name.trim()}
          className="btn btn--primary"
          id="submit-create-api-key-btn"
        >
          {loading ? "Creating…" : "Create API Key"}
        </button>
      </div>
    </form>
  );
}
