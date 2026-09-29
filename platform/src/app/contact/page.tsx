"use client";

import { FormEvent, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";

type Topic = "enterprise" | "billing" | "general";

export default function ContactPage() {
  const searchParams = useSearchParams();
  const requestedTopic = searchParams.get("topic");
  const [topic, setTopic] = useState<Topic>(requestedTopic === "billing" ? "billing" : requestedTopic === "general" ? "general" : "enterprise");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState("");
  const [state, setState] = useState<{ kind: "idle" | "sending" | "success" | "error"; message?: string }>({ kind: "idle" });
  const isLoading = state.kind === "sending";

  async function submit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    setState({ kind: "sending" });
    try {
      const response = await fetch("/api/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, email, topic, message }),
      });
      const payload = await response.json() as { error?: string };
      if (!response.ok) {
        setState({ kind: "error", message: payload.error ?? "Your message could not be sent." });
        return;
      }
      setState({ kind: "success", message: "Your message has been delivered to the SkillOS Labs Inc team." });
      setMessage("");
    } catch {
      setState({ kind: "error", message: "Could not reach SkillOS Labs Inc. Check your connection and try again." });
    }
  }

  return (
    <div className="section">
      <div className="container" style={{ maxWidth: 720 }}>
        <Link href="/pricing" className="breadcrumb__link">← Back to pricing</Link>
        <header style={{ marginTop: "var(--space-6)", marginBottom: "var(--space-8)" }}>
          <h1>Contact SkillOS Labs Inc</h1>
          <p style={{ color: "var(--text-secondary)", maxWidth: 620 }}>For enterprise deployments, billing changes, annual plans, and migrations. We will use your details only to respond to this request.</p>
        </header>
        <form onSubmit={submit} className="card" style={{ display: "grid", gap: "var(--space-4)", padding: "var(--space-6)" }}>
          <label>Name<input required value={name} onChange={(event) => setName(event.target.value)} maxLength={120} className="input" autoComplete="name" /></label>
          <label>Email<input required type="email" value={email} onChange={(event) => setEmail(event.target.value)} className="input" autoComplete="email" /></label>
          <label>How can we help?
            <select value={topic} onChange={(event) => setTopic(event.target.value as Topic)} className="input">
              <option value="enterprise">Enterprise sales</option>
              <option value="billing">Billing or subscription change</option>
              <option value="general">General enquiry</option>
            </select>
          </label>
          <label>Message<textarea required value={message} onChange={(event) => setMessage(event.target.value)} minLength={20} maxLength={5_000} rows={7} className="input" placeholder="Tell us what you need, including plan and billing interval if relevant." /></label>
          <button type="submit" className="btn btn--primary" disabled={state.kind === "sending"}>{state.kind === "sending" ? "Sending…" : "Send message"}</button>
          {state.kind !== "idle" && <p role={state.kind === "error" ? "alert" : "status"} style={{ margin: 0, color: state.kind === "error" ? "var(--error)" : "var(--green)" }}>{state.message}</p>}
        </form>
      </div>
    </div>
  );
}
