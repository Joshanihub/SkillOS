"use client";

import { useState } from "react";
import Link from "next/link";
import {
  ArrowUpRight,
  CircleNotch,
  Sparkle,
  ShieldWarning,
  WarningCircle,
  ArrowRight,
  Scales,
  CheckCircle,
  ArrowSquareOut,
  Check,
  ShareNetwork,
} from "@phosphor-icons/react";
import type { GroundedAnswer } from "@/lib/grounded-types";
import { isHumanDecisionAligned, type AiRecommendation } from "@/lib/decision-accountability";

const industries = [
  "General",
  "Healthcare",
  "Finance",
  "Fintech",
  "Legal",
  "Cybersecurity",
  "Agriculture",
  "Education",
  "Manufacturing",
  "Logistics",
  "Energy",
  "Real Estate",
  "Government",
  "Retail",
  "Media",
  "Technology",
  "Architecture",
];

const EXAMPLE_PROMPTS = [
  { label: "Legal", text: "What are the new GDPR penalties for AI-generated content in 2026?" },
  { label: "Fintech", text: "What are the compliance requirements for automated payment reconciliation under PSD2?" },
  { label: "Cybersecurity", text: "What are the primary zero-day mitigations for agentic MCP stdio execution?" },
  { label: "Healthcare", text: "What evidence supports GLP-1 agonists for non-diabetic obesity treatment?" },
  { label: "Energy", text: "What are the NFPA 855 fire suppression standards for utility-scale BESS microgrids?" },
  { label: "Agriculture", text: "What are the pre-harvest interval (PHI) compliance guidelines for biological pesticides?" },
];

export function AnswerStudio() {
  const [question, setQuestion] = useState("");
  const [industry, setIndustry] = useState("General");
  const [answer, setAnswer] = useState<GroundedAnswer | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [shareCopied, setShareCopied] = useState(false);

  const handleShareAnswer = async () => {
    if (!answer) return;
    const receipts = answer.evidence.map((e, idx) => `${idx + 1}. ${e.title} (${e.url})`).join("\n");
    const markdownText = `# Research: ${question}\n\nTrust Score: ${answer.confidence}%\nIndustry: ${answer.industry ?? "General"}\n\n## What\n${answer.what}\n\n## Why\n${answer.why}\n\n## When\n${answer.when}\n\n## How\n${answer.how}\n\n## Evidence Receipts\n${receipts}\n\nGenerated with SkillOS Labs Inc Answer Studio — https://founderskillos.xyz/answers`;

    if (typeof navigator !== "undefined" && navigator.share) {
      try {
        await navigator.share({
          title: `Research: ${question}`,
          text: markdownText,
          url: window.location.href,
        });
        return;
      } catch {
        // user dismissed share or unsupported
      }
    }

    if (typeof navigator !== "undefined" && navigator.clipboard) {
      await navigator.clipboard.writeText(markdownText);
      setShareCopied(true);
      setTimeout(() => setShareCopied(false), 2500);
    }
  };

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!question.trim() || question.length < 8) return;
    setLoading(true); setError("");
    try {
      const response = await fetch("/api/answers", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ question, industry: industry === "General" ? undefined : industry }) });
      const payload = await response.json() as { answer?: GroundedAnswer; error?: string };
      if (!response.ok || !payload.answer) throw new Error(payload.error ?? "Unable to research this question.");
      setAnswer(payload.answer);
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Unable to research this question."); }
    finally { setLoading(false); }
  }

  return (
    <div>
      {/* Page Header */}
      <div style={{ background: "var(--surface-1)", borderBottom: "1px solid var(--border-subtle)", padding: "var(--space-16) 0 var(--space-12)" }}>
        <div className="container">
          <p style={{ fontSize: "var(--text-xs)", fontWeight: 700, letterSpacing: "0.2em", textTransform: "uppercase", color: "var(--accent)", marginBottom: "var(--space-5)" }}>
            Grounded intelligence / 01
          </p>
          <div style={{ display: "grid", gap: "var(--space-10)", gridTemplateColumns: "minmax(0, 1.2fr) minmax(0, 0.8fr)", alignItems: "end" }}>
            <h1 style={{ fontFamily: "var(--font-display)", fontSize: "clamp(3rem, 7vw, 6rem)", fontWeight: 400, lineHeight: 0.92, letterSpacing: "-0.04em", margin: 0 }}>
              Ask wider.<br />
              <em style={{ color: "var(--accent)", fontStyle: "italic" }}>Answer with receipts.</em>
            </h1>
            <p style={{ fontSize: "var(--text-base)", lineHeight: 1.75, color: "var(--text-secondary)", margin: 0, maxWidth: "40ch" }}>
              A research-first answer surface for the questions behind decisions. Every result shows its evidence, confidence, and blind spots before you act.
            </p>
          </div>
        </div>
      </div>

      {/* Search Form */}
      <div className="container" style={{ paddingTop: "var(--space-10)", paddingBottom: answer ? 0 : "var(--space-6)" }}>
        <form onSubmit={submit} style={{ background: "var(--bg-surface)", border: "1.5px solid var(--border-default)", borderRadius: "var(--radius-2xl)", padding: "var(--space-8)", boxShadow: "var(--shadow-lg)" }}>
          <label className="sr-only" htmlFor="answer-question">Your question</label>
          <textarea
            id="answer-question"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            minLength={8}
            required
            rows={3}
            placeholder="What do you need to understand, decide, or verify?"
            style={{
              width: "100%", minHeight: 88, resize: "none", background: "transparent",
              fontSize: "var(--text-xl)", lineHeight: 1.5, outline: "none",
              color: "var(--text-primary)", fontFamily: "inherit",
              border: "none", marginBottom: "var(--space-5)",
            }}
          />
          <div style={{ borderTop: "1px solid var(--border-subtle)", paddingTop: "var(--space-5)", display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "var(--space-4)" }}>
            <div style={{ display: "flex", flexWrap: "wrap", gap: "var(--space-2)" }} aria-label="Industry">
              {industries.map((item) => (
                <button
                  key={item}
                  type="button"
                  onClick={() => setIndustry(item)}
                  style={{
                    borderRadius: "var(--radius-full)",
                    border: `1px solid ${industry === item ? "var(--accent)" : "var(--border-default)"}`,
                    background: industry === item ? "var(--accent)" : "transparent",
                    color: industry === item ? "#fff" : "var(--text-secondary)",
                    padding: "6px 14px",
                    fontSize: "var(--text-xs)",
                    fontWeight: 600,
                    cursor: "pointer",
                    transition: "all 150ms",
                  }}
                >
                  {item}
                </button>
              ))}
            </div>
            <button
              disabled={loading}
              style={{
                display: "inline-flex", alignItems: "center", gap: "var(--space-2)",
                height: 48, paddingInline: "var(--space-6)",
                background: "var(--accent)", color: "#fff",
                border: "none", borderRadius: "var(--radius-full)",
                fontSize: "var(--text-sm)", fontWeight: 700,
                cursor: loading ? "not-allowed" : "pointer",
                opacity: loading ? 0.7 : 1,
                transition: "all 150ms",
                boxShadow: "0 4px 20px rgba(232,96,31,0.3)",
              }}
            >
              {loading ? <CircleNotch size={18} style={{ animation: "spin 1s linear infinite" }} /> : <Sparkle size={18} weight="fill" />}
              {loading ? "Researching..." : "Research answer"}
            </button>
          </div>
        </form>

        {error && (
          <p role="alert" style={{ marginTop: "var(--space-4)", display: "flex", alignItems: "center", gap: "var(--space-2)", padding: "var(--space-4)", background: "rgba(239,68,68,0.06)", border: "1px solid rgba(239,68,68,0.2)", borderRadius: "var(--radius-lg)", fontSize: "var(--text-sm)", color: "var(--red)" }}>
            <WarningCircle size={18} /> {error}
          </p>
        )}
      </div>

      {/* Empty State */}
      {!answer && !loading && (
        <div className="container" style={{ paddingBottom: "var(--space-16)" }}>
          <div style={{ borderTop: "1px solid var(--border-subtle)", paddingTop: "var(--space-10)", marginTop: "var(--space-6)" }}>
            <p style={{ fontSize: "var(--text-xs)", fontWeight: 700, letterSpacing: "0.15em", textTransform: "uppercase", color: "var(--text-tertiary)", marginBottom: "var(--space-6)" }}>
              Try one of these
            </p>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(280px, 1fr))", gap: "var(--space-3)" }}>
              {EXAMPLE_PROMPTS.map((p) => (
                <button
                  key={p.text}
                  type="button"
                  onClick={() => { setQuestion(p.text); setIndustry(p.label); }}
                  style={{
                    display: "flex", flexDirection: "column", alignItems: "flex-start",
                    gap: "var(--space-2)", padding: "var(--space-5)",
                    background: "var(--bg-surface)",
                    border: "1px solid var(--border-subtle)",
                    borderRadius: "var(--radius-xl)",
                    textAlign: "left", cursor: "pointer",
                    transition: "border-color 200ms, transform 300ms var(--ease-out-expo)",
                  }}
                  onMouseEnter={e => { (e.currentTarget as HTMLElement).style.borderColor = "var(--accent-border)"; (e.currentTarget as HTMLElement).style.transform = "translateY(-2px)"; }}
                  onMouseLeave={e => { (e.currentTarget as HTMLElement).style.borderColor = "var(--border-subtle)"; (e.currentTarget as HTMLElement).style.transform = "translateY(0)"; }}
                >
                  <span style={{ fontSize: "var(--text-xs)", fontWeight: 700, color: "var(--accent)", letterSpacing: "0.08em", textTransform: "uppercase" }}>{p.label}</span>
                  <span style={{ fontSize: "var(--text-sm)", color: "var(--text-primary)", lineHeight: 1.55, fontWeight: 500 }}>{p.text}</span>
                  <span style={{ marginTop: "auto", paddingTop: "var(--space-2)", display: "flex", alignItems: "center", gap: "var(--space-1)", fontSize: "var(--text-xs)", color: "var(--text-tertiary)" }}>
                    Use this prompt <ArrowRight size={12} />
                  </span>
                </button>
              ))}
            </div>
          </div>

          {/* How it works */}
          <div style={{ marginTop: "var(--space-12)", display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: "var(--space-8)" }}>
            {[
              { n: "01", label: "Ask", desc: "Write any question that needs a grounded, defensible answer." },
              { n: "02", label: "Research", desc: "SkillOS Labs Inc pulls live sources and ranks them by relevance and authority." },
              { n: "03", label: "Verify", desc: "Every claim is checked against its evidence before you see it." },
              { n: "04", label: "Receipts", desc: "You get the answer, the confidence score, and the sources." },
            ].map((step) => (
              <div key={step.n}>
                <p style={{ fontFamily: "var(--font-display)", fontSize: "var(--text-4xl)", color: "var(--border-default)", lineHeight: 1, marginBottom: "var(--space-3)" }}>{step.n}</p>
                <p style={{ fontWeight: 700, marginBottom: "var(--space-2)", fontSize: "var(--text-base)" }}>{step.label}</p>
                <p style={{ fontSize: "var(--text-sm)", color: "var(--text-secondary)", lineHeight: 1.65 }}>{step.desc}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Active Research Loading State (prevents layout collapse & footer jump) */}
      {loading && (
        <div className="container" style={{ paddingBlock: "var(--space-12)", minHeight: "650px" }}>
          <div
            style={{
              display: "grid",
              gap: "var(--space-10)",
              gridTemplateColumns: "minmax(0, 1.3fr) minmax(0, 0.7fr)",
            }}
          >
            <div style={{ display: "flex", flexDirection: "column", gap: "var(--space-6)" }}>
              {/* Progress status card */}
              <div
                style={{
                  padding: "var(--space-6)",
                  borderRadius: "var(--radius-xl)",
                  border: "1px solid var(--accent-border)",
                  background: "var(--accent-muted)",
                  display: "flex",
                  flexDirection: "column",
                  gap: "var(--space-3)",
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: "var(--space-3)" }}>
                  <CircleNotch size={20} color="var(--accent)" style={{ animation: "spin 1s linear infinite" }} />
                  <strong style={{ color: "var(--text-primary)", fontSize: "var(--text-base)" }}>
                    Researching: &ldquo;{question.slice(0, 80)}{question.length > 80 ? "…" : ""}&rdquo;
                  </strong>
                </div>
                <p style={{ fontSize: "var(--text-sm)", color: "var(--text-secondary)", margin: 0 }}>
                  Querying live domain sources, scoring factual claim authority, and validating evidence citations...
                </p>
                <div style={{ display: "flex", gap: "var(--space-2)", marginTop: "var(--space-2)" }}>
                  <span style={{ fontSize: "var(--text-xs)", padding: "2px 8px", borderRadius: "var(--radius-full)", background: "rgba(232, 96, 31, 0.2)", color: "var(--accent)", fontWeight: 600 }}>Phase 1: Search & Crawl</span>
                  <span style={{ fontSize: "var(--text-xs)", padding: "2px 8px", borderRadius: "var(--radius-full)", background: "var(--surface-2)", color: "var(--text-secondary)" }}>Phase 2: Fact Scoring</span>
                  <span style={{ fontSize: "var(--text-xs)", padding: "2px 8px", borderRadius: "var(--radius-full)", background: "var(--surface-2)", color: "var(--text-secondary)" }}>Phase 3: Grounded Synthesis</span>
                </div>
              </div>

              {/* Shimmer sections */}
              {["What", "Why", "When", "How"].map((label, idx) => (
                <div
                  key={label}
                  style={{
                    display: "grid",
                    gridTemplateColumns: "6rem 1fr",
                    gap: "var(--space-5)",
                    borderTop: "1px solid var(--border-subtle)",
                    paddingTop: "var(--space-5)",
                    animation: `pulse 1.8s ease-in-out infinite ${idx * 0.15}s`,
                  }}
                >
                  <p style={{ fontSize: "var(--text-xs)", fontWeight: 700, letterSpacing: "0.18em", textTransform: "uppercase", color: "var(--text-tertiary)", paddingTop: 4 }}>
                    {label}
                  </p>
                  <div style={{ display: "flex", flexDirection: "column", gap: "var(--space-2)" }}>
                    <div style={{ width: "95%", height: "20px", background: "var(--surface-2)", borderRadius: "var(--radius-sm)" }} />
                    <div style={{ width: "88%", height: "20px", background: "var(--surface-2)", borderRadius: "var(--radius-sm)" }} />
                    <div style={{ width: "65%", height: "20px", background: "var(--surface-2)", borderRadius: "var(--radius-sm)", opacity: 0.7 }} />
                  </div>
                </div>
              ))}
            </div>

            {/* Aside Evidence Skeleton */}
            <div style={{ display: "flex", flexDirection: "column", gap: "var(--space-5)" }}>
              <div
                style={{
                  borderRadius: "var(--radius-xl)",
                  border: "1px solid var(--border-default)",
                  background: "var(--bg-surface)",
                  padding: "var(--space-6)",
                  display: "flex",
                  flexDirection: "column",
                  gap: "var(--space-4)",
                }}
              >
                <div style={{ width: "120px", height: "16px", background: "var(--surface-2)", borderRadius: "var(--radius-sm)" }} />
                {[1, 2, 3].map((item) => (
                  <div key={item} style={{ display: "flex", flexDirection: "column", gap: "var(--space-2)", borderBottom: "1px solid var(--border-subtle)", paddingBottom: "var(--space-4)" }}>
                    <div style={{ width: "80%", height: "18px", background: "var(--surface-2)", borderRadius: "var(--radius-sm)" }} />
                    <div style={{ width: "100%", height: "14px", background: "var(--surface-2)", borderRadius: "var(--radius-sm)", opacity: 0.7 }} />
                    <div style={{ width: "40%", height: "12px", background: "var(--surface-2)", borderRadius: "var(--radius-sm)", opacity: 0.5 }} />
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Answer Results */}
      {answer && (
        <div className="container" style={{ paddingBlock: "var(--space-12)" }}>
          <section style={{ display: "grid", gap: "var(--space-10)", gridTemplateColumns: "minmax(0, 1.3fr) minmax(0, 0.7fr)" }} aria-live="polite">
            <div style={{ display: "flex", flexDirection: "column", gap: "var(--space-8)" }}>
              <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "var(--space-3)" }}>
                <span style={{ borderRadius: "var(--radius-full)", background: "var(--accent-muted)", padding: "4px 12px", fontSize: "var(--text-xs)", fontWeight: 700, letterSpacing: "0.1em", textTransform: "uppercase", color: "var(--accent)" }}>
                  {answer.industry ?? "General"}
                </span>
                <span
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 6,
                    borderRadius: "var(--radius-full)",
                    padding: "4px 12px",
                    fontSize: "var(--text-xs)",
                    fontWeight: 700,
                    background: answer.confidence >= 70 ? "rgba(34, 197, 94, 0.12)" : answer.confidence >= 50 ? "rgba(245, 158, 11, 0.12)" : "rgba(239, 68, 68, 0.12)",
                    color: answer.confidence >= 70 ? "#22c55e" : answer.confidence >= 50 ? "#f59e0b" : "#ef4444",
                    border: `1px solid ${answer.confidence >= 70 ? "rgba(34, 197, 94, 0.3)" : answer.confidence >= 50 ? "rgba(245, 158, 11, 0.3)" : "rgba(239, 68, 68, 0.3)"}`,
                  }}
                >
                  <CheckCircle size={14} weight="fill" />
                  Trust Score: {answer.confidence}%
                </span>
                <button
                  type="button"
                  onClick={handleShareAnswer}
                  className="btn btn--secondary btn--sm"
                  style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: "var(--text-xs)" }}
                  title="Share complete research with evidence receipts"
                >
                  {shareCopied ? (
                    <>
                      <Check size={14} weight="bold" color="#22c55e" />
                      <span style={{ color: "#22c55e" }}>Copied Research!</span>
                    </>
                  ) : (
                    <>
                      <ShareNetwork size={14} weight="duotone" />
                      <span>Share Research</span>
                    </>
                  )}
                </button>
              </div>
              <AnswerSection label="What" copy={answer.what} evidenceIndexes={answer.sectionEvidence.what} />
              <AnswerSection label="Why" copy={answer.why} evidenceIndexes={answer.sectionEvidence.why} />
              <AnswerSection label="When" copy={answer.when} evidenceIndexes={answer.sectionEvidence.when} />
              <AnswerSection label="How" copy={answer.how} evidenceIndexes={answer.sectionEvidence.how} />

              <DecisionRecorderCard answer={answer} />
            </div>
            <aside style={{ display: "flex", flexDirection: "column", gap: "var(--space-5)", position: "sticky", top: 88, alignSelf: "start" }}>
              {answer.requiresCaution && (
                <div style={{ borderRadius: "var(--radius-xl)", border: "1px solid var(--accent-border)", background: "var(--accent-muted)", padding: "var(--space-6)" }}>
                  <ShieldWarning size={22} style={{ marginBottom: "var(--space-3)", color: "var(--accent)" }} weight="fill" />
                  <h2 style={{ fontSize: "var(--text-base)", fontWeight: 700, marginBottom: "var(--space-3)" }}>Use with care</h2>
                  <ul style={{ display: "flex", flexDirection: "column", gap: "var(--space-2)", fontSize: "var(--text-sm)", lineHeight: 1.65, color: "var(--text-secondary)", listStyle: "disc", paddingLeft: "var(--space-4)" }}>
                    {answer.limitations.map((item) => <li key={item}>{item}</li>)}
                  </ul>
                </div>
              )}
              <div style={{ borderRadius: "var(--radius-xl)", border: "1px solid var(--border-default)", background: "var(--bg-surface)", padding: "var(--space-6)" }}>
                <p style={{ fontSize: "var(--text-xs)", fontWeight: 700, letterSpacing: "0.18em", textTransform: "uppercase", color: "var(--text-tertiary)", marginBottom: "var(--space-5)" }}>
                  Evidence / {answer.evidence.length}
                </p>
                <ol style={{ display: "flex", flexDirection: "column", gap: "var(--space-5)" }}>
                  {answer.evidence.map((item, index) => (
                    <li key={item.url} id={`evidence-${index + 1}`} style={{ borderBottom: "1px solid var(--border-subtle)", paddingBottom: "var(--space-5)", scrollMarginTop: 96 }}>
                      <a href={item.url} target="_blank" rel="noreferrer" style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: "var(--space-3)", fontWeight: 600, fontSize: "var(--text-sm)", lineHeight: 1.5, color: "var(--text-primary)" }}>
                        <span>{index + 1}. {item.title}</span>
                        <ArrowUpRight size={16} style={{ flexShrink: 0, marginTop: 2 }} />
                      </a>
                      <p style={{ marginTop: "var(--space-2)", fontSize: "var(--text-sm)", lineHeight: 1.6, color: "var(--text-secondary)" }}>{item.snippet}</p>
                      <p style={{ marginTop: "var(--space-2)", fontSize: "var(--text-xs)", color: "var(--text-tertiary)" }}>Retrieved {new Date(item.retrievedAt).toLocaleDateString()} &middot; relevance {item.score}%</p>
                    </li>
                  ))}
                </ol>
              </div>
            </aside>
          </section>
        </div>
      )}
    </div>
  );
}

function AnswerSection({ label, copy, evidenceIndexes }: { label: string; copy: string; evidenceIndexes: number[] }) {
  return (
    <article style={{ display: "grid", gridTemplateColumns: "6rem 1fr", gap: "var(--space-5)", borderTop: "1px solid var(--border-subtle)", paddingTop: "var(--space-5)" }}>
      <p style={{ fontSize: "var(--text-xs)", fontWeight: 700, letterSpacing: "0.18em", textTransform: "uppercase", color: "var(--text-tertiary)", paddingTop: 4 }}>{label}</p>
      <div>
        <p style={{ fontSize: "var(--text-lg)", lineHeight: 1.75, color: "var(--text-primary)" }}>{copy}</p>
        {evidenceIndexes.length > 0 ? (
          <p style={{ display: "flex", gap: "var(--space-2)", marginTop: "var(--space-3)", fontSize: "var(--text-xs)", color: "var(--text-tertiary)" }}>
            Evidence: {evidenceIndexes.map((index) => <a key={index} href={`#evidence-${index + 1}`} style={{ color: "var(--accent)", fontWeight: 700 }}>[{index + 1}]</a>)}
          </p>
        ) : (
          <p style={{ marginTop: "var(--space-3)", fontSize: "var(--text-xs)", color: "var(--text-tertiary)" }}>No direct source supports this guidance.</p>
        )}
      </div>
    </article>
  );
}

function DecisionRecorderCard({ answer }: { answer: GroundedAnswer }) {
  const [decision, setDecision] = useState<"APPROVED" | "MODIFIED" | "REJECTED" | "DEFERRED">("APPROVED");
  const [confidence, setConfidence] = useState<"HIGH" | "MEDIUM" | "LOW">("HIGH");
  const [statedReason, setStatedReason] = useState("");
  const [outcomePrediction, setOutcomePrediction] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{ id: string; alignedWithAi: boolean; createdAt: string } | null>(null);

  const aiRecommendationChoice: AiRecommendation = answer.confidence >= 70 ? "APPROVE" : answer.requiresCaution ? "MODIFY" : "DEFER";
  const isOverride = !isHumanDecisionAligned(aiRecommendationChoice, decision);

  async function handleRecordDecision(e: React.FormEvent) {
    e.preventDefault();
    if (isOverride && statedReason.trim().length < 50) {
      setError("Overriding an AI recommendation requires a stated rationale of at least 50 characters.");
      return;
    }
    setLoading(true);
    setError(null);

    const idempotencyKey = `ans_dec_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
    const payload = {
      idempotencyKey,
      type: "BOARDROOM_VERDICT",
      context: `Answer Studio grounded research on: "${answer.question.slice(0, 300)}"`,
      aiRecommendation: {
        model: "SkillOS Labs Inc-grounding-sds-v1",
        recommendation: aiRecommendationChoice,
        reasoning: `${answer.what} ${answer.why}`.slice(0, 1000),
        confidence: answer.confidence >= 80 ? "HIGH" : answer.confidence >= 50 ? "MEDIUM" : "LOW",
        evidenceCited: answer.evidence.map((item) => item.title).slice(0, 10),
        warningsIssued: answer.limitations.slice(0, 10),
      },
      humanDecision: {
        decision,
        confidence,
        statedReason: statedReason.trim() || undefined,
        outcomePrediction: outcomePrediction.trim() || undefined,
      },
    };

    try {
      const res = await fetch("/api/decisions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok || !data.decision) {
        throw new Error(data.error ?? "Failed to record decision in ledger.");
      }
      setResult(data.decision);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to persist decision.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div style={{ marginTop: "var(--space-8)", borderTop: "2px solid var(--border-default)", paddingTop: "var(--space-8)" }}>
      <div style={{ background: "var(--bg-surface)", border: "1.5px solid var(--border-default)", borderRadius: "var(--radius-xl)", padding: "var(--space-6)", boxShadow: "var(--shadow-md)" }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: "var(--space-2)", marginBottom: "var(--space-4)" }}>
          <div style={{ display: "flex", alignItems: "center", gap: "var(--space-2)" }}>
            <Scales size={22} color="var(--accent)" weight="duotone" />
            <h3 style={{ fontSize: "var(--text-base)", fontWeight: 700, margin: 0 }}>
              Enterprise Accountability Ledger
            </h3>
          </div>
          <span style={{ fontSize: "var(--text-xs)", color: "var(--text-tertiary)", fontWeight: 600 }}>
            Audit Schema: SDS-Decisions-v1
          </span>
        </div>

        <p style={{ fontSize: "var(--text-sm)", color: "var(--text-secondary)", marginBottom: "var(--space-5)", lineHeight: 1.6 }}>
          Turn this grounded research into a consequential, auditable enterprise decision record.
          SkillOS Labs Inc tracks whether your decision concurred or overrode the model, measuring long-term calibration.
        </p>

        {result ? (
          <div style={{ padding: "var(--space-5)", background: "rgba(34,197,94,0.06)", border: "1px solid rgba(34,197,94,0.25)", borderRadius: "var(--radius-lg)" }}>
            <div style={{ display: "flex", alignItems: "center", gap: "var(--space-2)", color: "#16a34a", marginBottom: "var(--space-2)" }}>
              <CheckCircle size={20} weight="fill" />
              <span style={{ fontWeight: 700, fontSize: "var(--text-sm)" }}>Decision Logged to Immutable Ledger</span>
            </div>
            <p style={{ fontSize: "var(--text-xs)", color: "var(--text-secondary)", marginBottom: "var(--space-4)" }}>
              Record ID: <code style={{ color: "var(--accent)", fontWeight: 600 }}>{result.id}</code> &middot;{" "}
              Status: <strong>{result.alignedWithAi ? "Aligned with AI recommendation" : "Reviewer Override (Review Obligation Triggered)"}</strong>
            </p>
            <div style={{ display: "flex", gap: "var(--space-3)" }}>
              <Link href="/admin/decisions" className="btn btn--secondary btn--sm" style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                View in Decision Ledger <ArrowSquareOut size={14} />
              </Link>
              <button
                type="button"
                onClick={() => setResult(null)}
                style={{ background: "transparent", border: "none", color: "var(--text-tertiary)", fontSize: "var(--text-xs)", cursor: "pointer", textDecoration: "underline" }}
              >
                Record another decision
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleRecordDecision} style={{ display: "flex", flexDirection: "column", gap: "var(--space-4)" }}>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: "var(--space-4)", background: "var(--surface-1)", padding: "var(--space-4)", borderRadius: "var(--radius-md)" }}>
              <div>
                <p style={{ fontSize: "var(--text-xs)", fontWeight: 700, color: "var(--text-tertiary)", textTransform: "uppercase", marginBottom: 4 }}>
                  AI Recommendation
                </p>
                <span style={{ fontSize: "var(--text-sm)", fontWeight: 700, color: "var(--accent)" }}>
                  {aiRecommendationChoice}
                </span>
                <span style={{ fontSize: "var(--text-xs)", color: "var(--text-secondary)", marginLeft: 6 }}>
                  (Confidence: {answer.confidence}%)
                </span>
              </div>
              <div>
                <p style={{ fontSize: "var(--text-xs)", fontWeight: 700, color: "var(--text-tertiary)", textTransform: "uppercase", marginBottom: 4 }}>
                  Governance Model
                </p>
                <span style={{ fontSize: "var(--text-sm)", color: "var(--text-primary)" }}>
                  SkillOS Labs Inc-grounding-engine
                </span>
              </div>
            </div>

            <div>
              <label style={{ display: "block", fontSize: "var(--text-xs)", fontWeight: 700, textTransform: "uppercase", color: "var(--text-secondary)", marginBottom: "var(--space-2)" }}>
                Your Decision
              </label>
              <div style={{ display: "flex", flexWrap: "wrap", gap: "var(--space-2)" }}>
                {(["APPROVED", "MODIFIED", "REJECTED", "DEFERRED"] as const).map((choice) => (
                  <button
                    key={choice}
                    type="button"
                    onClick={() => setDecision(choice)}
                    style={{
                      padding: "6px 14px",
                      borderRadius: "var(--radius-md)",
                      border: `1px solid ${decision === choice ? "var(--accent)" : "var(--border-default)"}`,
                      background: decision === choice ? "var(--accent)" : "transparent",
                      color: decision === choice ? "#fff" : "var(--text-secondary)",
                      fontSize: "var(--text-xs)",
                      fontWeight: 600,
                      cursor: "pointer",
                      transition: "all 150ms",
                    }}
                  >
                    {choice}
                  </button>
                ))}
              </div>
            </div>

            <div style={{ display: "flex", gap: "var(--space-4)", flexWrap: "wrap" }}>
              <div style={{ flex: 1, minWidth: 200 }}>
                <label style={{ display: "block", fontSize: "var(--text-xs)", fontWeight: 700, textTransform: "uppercase", color: "var(--text-secondary)", marginBottom: "var(--space-2)" }}>
                  Decision Confidence
                </label>
                <div style={{ display: "flex", gap: "var(--space-2)" }}>
                  {(["HIGH", "MEDIUM", "LOW"] as const).map((level) => (
                    <button
                      key={level}
                      type="button"
                      onClick={() => setConfidence(level)}
                      style={{
                        padding: "5px 12px",
                        borderRadius: "var(--radius-sm)",
                        border: `1px solid ${confidence === level ? "var(--text-primary)" : "var(--border-default)"}`,
                        background: confidence === level ? "var(--surface-2)" : "transparent",
                        color: confidence === level ? "var(--text-primary)" : "var(--text-tertiary)",
                        fontSize: "var(--text-xs)",
                        fontWeight: 600,
                        cursor: "pointer",
                      }}
                    >
                      {level}
                    </button>
                  ))}
                </div>
              </div>

              <div style={{ flex: 2, minWidth: 240 }}>
                <label style={{ display: "block", fontSize: "var(--text-xs)", fontWeight: 700, textTransform: "uppercase", color: "var(--text-secondary)", marginBottom: "var(--space-2)" }}>
                  Predicted Outcome (Optional)
                </label>
                <input
                  type="text"
                  placeholder="e.g., Full compliance achieved without regulatory non-compliance fines"
                  value={outcomePrediction}
                  onChange={(e) => setOutcomePrediction(e.target.value)}
                  style={{
                    width: "100%",
                    padding: "8px 12px",
                    background: "var(--surface-1)",
                    border: "1px solid var(--border-default)",
                    borderRadius: "var(--radius-sm)",
                    color: "var(--text-primary)",
                    fontSize: "var(--text-xs)",
                  }}
                />
              </div>
            </div>

            <div>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "var(--space-2)" }}>
                <label style={{ fontSize: "var(--text-xs)", fontWeight: 700, textTransform: "uppercase", color: "var(--text-secondary)" }}>
                  Stated Rationale {isOverride && <span style={{ color: "var(--red)" }}>*(Min 50 chars for Override)</span>}
                </label>
                <button
                  type="button"
                  onClick={() => setStatedReason("Institutional risk review confirms compliance with Article 83 parameters and authorizes rollout subject to audit.")}
                  style={{ background: "transparent", border: "none", color: "var(--accent)", fontSize: "var(--text-xs)", cursor: "pointer", fontWeight: 600 }}
                >
                  Insert Sample Rationale
                </button>
              </div>
              <textarea
                rows={2}
                placeholder={isOverride ? "Provide detailed justification for overriding the AI recommendation (required min 50 characters)..." : "Reason or justification for this decision (optional)..."}
                value={statedReason}
                onChange={(e) => setStatedReason(e.target.value)}
                style={{
                  width: "100%",
                  padding: "8px 12px",
                  background: "var(--surface-1)",
                  border: "1px solid var(--border-default)",
                  borderRadius: "var(--radius-sm)",
                  color: "var(--text-primary)",
                  fontSize: "var(--text-xs)",
                  fontFamily: "inherit",
                }}
              />
              {isOverride && (
                <p style={{ fontSize: "var(--text-xs)", color: statedReason.length >= 50 ? "#16a34a" : "var(--text-tertiary)", marginTop: 4 }}>
                  {statedReason.length}/50 characters minimum {statedReason.length >= 50 && "✓"}
                </p>
              )}
            </div>

            {error && (
              <p style={{ color: "var(--red)", fontSize: "var(--text-xs)", display: "flex", alignItems: "center", gap: 6, margin: 0 }}>
                <WarningCircle size={15} /> {error}
              </p>
            )}

            <div style={{ display: "flex", justifyContent: "flex-end", marginTop: "var(--space-2)" }}>
              <button
                type="submit"
                disabled={loading}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 8,
                  height: 40,
                  paddingInline: "var(--space-5)",
                  background: "var(--accent)",
                  color: "#fff",
                  border: "none",
                  borderRadius: "var(--radius-md)",
                  fontSize: "var(--text-xs)",
                  fontWeight: 700,
                  cursor: loading ? "not-allowed" : "pointer",
                  opacity: loading ? 0.7 : 1,
                }}
              >
                {loading ? <CircleNotch size={16} style={{ animation: "spin 1s linear infinite" }} /> : <Check size={16} weight="bold" />}
                {loading ? "Recording..." : "Record Immutable Decision"}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}

