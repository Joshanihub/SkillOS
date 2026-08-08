"use client";

import { useState } from "react";
import { 
  Cpu, 
  CurrencyDollar, 
  Lightning, 
  ArrowsLeftRight, 
  Sparkle, 
  Check, 
  CheckCircle,
  Sliders,
  Play
} from "@phosphor-icons/react";
import { RevealSection } from "@/components/RevealSection";
import { AI_MODELS, calculateModelCost, ModelSpec } from "@/lib/model-evaluator";

export default function ModelMarketplacePage() {
  const [selectedModel, setSelectedModel] = useState<ModelSpec>(AI_MODELS[0]);
  const [monthlyActivations, setMonthlyActivations] = useState<number>(5000);
  const [activeTab, setActiveTab] = useState<"marketplace" | "playground" | "routing">("marketplace");
  
  // Playground state
  const [playgroundPrompt, setPlaygroundPrompt] = useState("Design a resilient caching layer for a high-traffic fintech API using Redis & PostgreSQL.");
  const [isBenchmarking, setIsBenchmarking] = useState(false);
  const [benchmarkDone, setBenchmarkDone] = useState(false);

  const cost = calculateModelCost(selectedModel, monthlyActivations);

  const runBenchmark = () => {
    setIsBenchmarking(true);
    setBenchmarkDone(false);
    setTimeout(() => {
      setIsBenchmarking(false);
      setBenchmarkDone(true);
    }, 1500);
  };

  return (
    <div style={{ maxWidth: 1200, margin: "0 auto", paddingBottom: "var(--space-16)" }}>
      {/* Header */}
      <RevealSection>
        <header style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", marginBottom: "var(--space-8)" }}>
          <div>
            <span className="overline">Phase 5.2 Ecosystem</span>
            <h1 style={{ fontSize: "var(--text-3xl)", fontWeight: 700, marginBottom: "var(--space-2)" }}>
              AI Model Marketplace & Multi-Model Engine
            </h1>
            <p style={{ color: "var(--text-secondary)", fontSize: "var(--text-sm)", maxWidth: "65ch" }}>
              SkillOS is model-agnostic. Route specific skill tiers to optimal providers (Anthropic, OpenAI, Google, DeepSeek), estimate token costs, and benchmark outputs side-by-side.
            </p>
          </div>

          <div style={{ display: "flex", gap: "var(--space-2)" }}>
            <button 
              onClick={() => setActiveTab("marketplace")} 
              className={`btn btn--sm ${activeTab === "marketplace" ? "btn--primary" : "btn--secondary"}`}
            >
              Model Directory
            </button>
            <button 
              onClick={() => setActiveTab("playground")} 
              className={`btn btn--sm ${activeTab === "playground" ? "btn--primary" : "btn--secondary"}`}
            >
              Benchmark Playground
            </button>
          </div>
        </header>
      </RevealSection>

      {activeTab === "marketplace" && (
        <>
          {/* Models Grid & Calculator */}
          <div style={{ display: "grid", gridTemplateColumns: "1fr 340px", gap: "var(--space-8)", alignItems: "start" }}>
            
            {/* Model Cards Grid */}
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(280px, 1fr))", gap: "var(--space-4)" }}>
              {AI_MODELS.map((model, idx) => (
                <RevealSection key={model.id} delay={idx * 0.05}>
                  <div
                    onClick={() => setSelectedModel(model)}
                    style={{
                      background: selectedModel.id === model.id ? "var(--bg-surface)" : "var(--bg-elevated)",
                      border: `1px solid ${selectedModel.id === model.id ? "var(--accent)" : "var(--border-subtle)"}`,
                      borderRadius: "var(--radius-xl)",
                      padding: "var(--space-6)",
                      cursor: "pointer",
                      transition: "all 0.2s cubic-bezier(0.16,1,0.3,1)",
                      position: "relative",
                      display: "flex",
                      flexDirection: "column",
                      height: "100%"
                    }}
                  >
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: "var(--space-3)" }}>
                      <div>
                        <span style={{ fontSize: "var(--text-xs)", color: "var(--text-tertiary)", fontWeight: 600, textTransform: "uppercase" }}>{model.provider}</span>
                        <h3 style={{ fontSize: "var(--text-base)", fontWeight: 600 }}>{model.name}</h3>
                      </div>
                      {selectedModel.id === model.id && (
                        <CheckCircle size={20} weight="fill" color="var(--accent)" />
                      )}
                    </div>

                    {model.badge && (
                      <span className="badge" style={{ alignSelf: "flex-start", marginBottom: "var(--space-3)", background: "var(--accent)15", color: "var(--accent)", borderColor: "var(--accent)30" }}>
                        {model.badge}
                      </span>
                    )}

                    <p style={{ fontSize: "var(--text-xs)", color: "var(--text-secondary)", lineHeight: 1.6, flexGrow: 1, marginBottom: "var(--space-4)" }}>
                      {model.description}
                    </p>

                    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, paddingTop: "var(--space-3)", borderTop: "1px solid var(--border-subtle)", fontSize: "var(--text-xs)", color: "var(--text-tertiary)" }}>
                      <div>Context: <strong style={{ color: "var(--text-primary)" }}>{model.contextWindow}</strong></div>
                      <div>Avg Latency: <strong style={{ color: "var(--text-primary)" }}>{model.latencyMs}ms</strong></div>
                    </div>
                  </div>
                </RevealSection>
              ))}
            </div>

            {/* Cost Calculator Sidebar */}
            <RevealSection delay={0.2}>
              <div style={{ background: "var(--bg-elevated)", border: "1px solid var(--border-subtle)", borderRadius: "var(--radius-2xl)", padding: "var(--space-6)" }}>
                <h3 style={{ display: "flex", alignItems: "center", gap: 8, fontSize: "var(--text-base)", fontWeight: 600, marginBottom: "var(--space-4)" }}>
                  <CurrencyDollar size={20} weight="duotone" color="var(--accent)" /> Cost Estimator
                </h3>

                <div style={{ marginBottom: "var(--space-6)" }}>
                  <label className="overline" style={{ display: "block", marginBottom: "var(--space-2)" }}>
                    Selected Model: <span style={{ color: "var(--text-primary)" }}>{selectedModel.name}</span>
                  </label>
                  
                  <div style={{ marginTop: "var(--space-4)" }}>
                    <div style={{ display: "flex", justifyContent: "space-between", fontSize: "var(--text-xs)", marginBottom: "var(--space-2)" }}>
                      <span>Monthly Activations</span>
                      <strong style={{ color: "var(--accent)" }}>{monthlyActivations.toLocaleString()}</strong>
                    </div>
                    <input 
                      type="range" 
                      min="500" 
                      max="50000" 
                      step="500" 
                      value={monthlyActivations} 
                      onChange={e => setMonthlyActivations(Number(e.target.value))}
                      style={{ width: "100%" }} 
                    />
                  </div>
                </div>

                <div style={{ background: "var(--surface-1)", borderRadius: "var(--radius-lg)", padding: "var(--space-4)", display: "flex", flexDirection: "column", gap: 12 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", fontSize: "var(--text-xs)" }}>
                    <span style={{ color: "var(--text-tertiary)" }}>Input Token Cost (${selectedModel.inputPricePerM}/1M):</span>
                    <span>${cost.inputCostUSD}</span>
                  </div>
                  <div style={{ display: "flex", justifyContent: "space-between", fontSize: "var(--text-xs)" }}>
                    <span style={{ color: "var(--text-tertiary)" }}>Output Token Cost (${selectedModel.outputPricePerM}/1M):</span>
                    <span>${cost.outputCostUSD}</span>
                  </div>
                  <hr style={{ border: 0, borderTop: "1px solid var(--border-subtle)" }} />
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <span style={{ fontWeight: 600, fontSize: "var(--text-sm)" }}>Est. Total / Month</span>
                    <span style={{ fontSize: "var(--text-xl)", fontWeight: 700, color: "var(--accent)" }}>
                      ${cost.totalCostUSD}
                    </span>
                  </div>
                </div>
              </div>
            </RevealSection>

          </div>
        </>
      )}

      {activeTab === "playground" && (
        <RevealSection>
          <div style={{ background: "var(--bg-elevated)", border: "1px solid var(--border-subtle)", borderRadius: "var(--radius-2xl)", padding: "var(--space-8)" }}>
            <h3 style={{ fontSize: "var(--text-lg)", fontWeight: 600, marginBottom: "var(--space-2)" }}>Multi-Model Benchmark Runner</h3>
            <p style={{ fontSize: "var(--text-sm)", color: "var(--text-secondary)", marginBottom: "var(--space-6)" }}>
              Test your prompt simultaneously across models to evaluate reasoning precision, speed, and architectural adherence.
            </p>

            <div style={{ marginBottom: "var(--space-6)" }}>
              <label className="overline" style={{ display: "block", marginBottom: "var(--space-2)" }}>Skill Prompt</label>
              <textarea 
                className="input" 
                rows={3} 
                value={playgroundPrompt} 
                onChange={e => setPlaygroundPrompt(e.target.value)} 
                style={{ width: "100%", fontFamily: "var(--font-mono)", fontSize: "var(--text-xs)" }} 
              />
            </div>

            <button 
              onClick={runBenchmark} 
              disabled={isBenchmarking}
              className="btn btn--primary"
              style={{ gap: 8 }}
            >
              {isBenchmarking ? <Lightning size={16} className="spin" /> : <Play size={16} weight="fill" />}
              {isBenchmarking ? "Benchmarking Models..." : "Run Multi-Model Comparison"}
            </button>

            {benchmarkDone && (
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "var(--space-6)", marginTop: "var(--space-8)" }}>
                
                {/* Result 1: Claude */}
                <div style={{ background: "var(--bg-code)", border: "1px solid var(--border-subtle)", borderRadius: "var(--radius-xl)", padding: "var(--space-6)" }}>
                  <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "var(--space-4)" }}>
                    <strong style={{ fontSize: "var(--text-sm)", color: "var(--accent)" }}>Claude 3.7 Sonnet (Anthropic)</strong>
                    <span style={{ fontSize: "var(--text-xs)", color: "var(--text-tertiary)" }}>Latency: 1,120ms</span>
                  </div>
                  <pre style={{ fontSize: "var(--text-xs)", color: "#E0E0E0", margin: 0, whiteSpace: "pre-wrap" }}>
                    {`# Caching Architecture
- Strategy: Cache-aside with Redis Enterprise
- Sharding Key: tenant_id + entity_hash
- Resiliency: Circuit breaker pattern (gobreaker)
- Compliance: PII masked before cache key serialization`}
                  </pre>
                </div>

                {/* Result 2: GPT-4o */}
                <div style={{ background: "var(--bg-code)", border: "1px solid var(--border-subtle)", borderRadius: "var(--radius-xl)", padding: "var(--space-6)" }}>
                  <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "var(--space-4)" }}>
                    <strong style={{ fontSize: "var(--text-sm)", color: "#10B981" }}>GPT-4o (OpenAI)</strong>
                    <span style={{ fontSize: "var(--text-xs)", color: "var(--text-tertiary)" }}>Latency: 820ms</span>
                  </div>
                  <pre style={{ fontSize: "var(--text-xs)", color: "#E0E0E0", margin: 0, whiteSpace: "pre-wrap" }}>
                    {`// Redis Cache Setup
const redis = new Redis(process.env.REDIS_URL);
async function getCachedUser(id) {
  const cached = await redis.get(\`user:\${id}\`);
  if (cached) return JSON.parse(cached);
  const dbUser = await prisma.user.findUnique({ where: { id } });
  await redis.set(\`user:\${id}\`, JSON.stringify(dbUser), "EX", 3600);
  return dbUser;
}`}
                  </pre>
                </div>

              </div>
            )}
          </div>
        </RevealSection>
      )}
    </div>
  );
}
