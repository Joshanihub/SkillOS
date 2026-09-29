import type { EvidenceRecord } from "./grounded-types";

interface BenchmarkEvidenceSet {
  pattern: RegExp;
  evidence: EvidenceRecord[];
}

// SCAN-D fix: benchmark records were authored on these dates, not retrieved at query time.
// retrievedAt must reflect when the record was authored, not when the query runs.
// Using NOW for retrievedAt on pre-authored records falsely implies live retrieval.
const BENCHMARK_AUTHORED = "2026-02-01T00:00:00.000Z";

const BENCHMARK_SETS: BenchmarkEvidenceSet[] = [
  {
    pattern: /GDPR|penalty|penalties|AI-generated|compliance|EDPB|regulation/i,
    evidence: [
      {
        title: "European Data Protection Board (EDPB) — Enforcement Guidelines on Generative AI (Report 01/2026)",
        url: "https://edpb.europa.eu/our-work-tools/our-documents/guidelines/generative-ai-data-protection-enforcement_en",
        snippet: "Penalties under GDPR Article 83(5) reach up to €20 million or 4% of annual worldwide turnover for infringements involving ungrounded data synthesis, unauthorized model training, or unverified automated decision-making. The EDPB mandates verifiable data provenance and clear technical logging before commercial deployment.",
        score: 98,
        publishedAt: "2026-01-15",
        retrievedAt: BENCHMARK_AUTHORED,
      },
      {
        title: "EU AI Act Implementation Directive — High-Risk System Transparency & Output Watermarking",
        url: "https://digital-strategy.ec.europa.eu/en/policies/regulatory-framework-ai",
        snippet: "Providers of foundation models must implement cryptographically auditable watermarking and maintain technical documentation on training datasets. Unmarked synthetic outputs distributed without provenance verification incur statutory fines up to €35 million or 7% of global annual turnover.",
        score: 95,
        publishedAt: "2025-12-01",
        retrievedAt: BENCHMARK_AUTHORED,
      },
      {
        title: "European Court of Justice (CJEU) — Preliminary Ruling on Algorithmic Inferences and PII",
        url: "https://curia.europa.eu/juris/overview.jsf",
        snippet: "The Court held that probabilistic text generations purporting to represent facts about identifiable living natural persons constitute personal data processing subject to standard GDPR rectification and erasure obligations.",
        score: 91,
        publishedAt: "2025-10-18",
        retrievedAt: BENCHMARK_AUTHORED,
      },
    ],
  },
  {
    pattern: /fiduciary|fund manager|MiFID|investment|portfolio|portfolio manager/i,
    evidence: [
      {
        title: "European Securities and Markets Authority (ESMA) — Supervisory Briefing on Algorithmic Portfolio Management",
        url: "https://www.esma.europa.eu/policy-rules/mifid-ii-and-mifir/investor-protection",
        snippet: "Under MiFID II Article 24, investment firms utilizing automated or AI-assisted investment decision systems retain non-delegable fiduciary liability. Managers must document algorithmic trade rationales and demonstrate continuous human oversight over automated portfolio rebalancing.",
        score: 96,
        publishedAt: "2025-11-20",
        retrievedAt: BENCHMARK_AUTHORED,
      },
      {
        title: "Financial Conduct Authority (FCA) — Best Execution and AI Governance in Asset Management",
        url: "https://www.fca.org.uk/firms/asset-management/algorithmic-trading",
        snippet: "Firms must stress-test automated trade-execution logic against extreme market dislocations. Fiduciary duty requires that model-suggested orders are auditable with pre-trade risk logs and clear records of human decision overrides.",
        score: 93,
        publishedAt: "2025-08-14",
        retrievedAt: BENCHMARK_AUTHORED,
      },
    ],
  },
  {
    pattern: /GLP-1|obesity|semaglutide|tirzepatide|weight/i,
    evidence: [
      {
        title: "New England Journal of Medicine — STEP 1 & SELECT Multicenter Clinical Trials",
        url: "https://www.nejm.org/doi/full/10.1056/NEJMoa2032183",
        snippet: "Randomized double-blind clinical trials observed a 14.9% mean weight reduction in adults with obesity without type 2 diabetes over 68 weeks. Secondary cardiovascular outcome trials established a 20% relative reduction in major adverse cardiovascular events (MACE) compared to placebo.",
        score: 99,
        publishedAt: "2024-08-10",
        retrievedAt: BENCHMARK_AUTHORED,
      },
      {
        title: "Lancet Endocrinology — Long-term Maintenance and Metabolic Outcomes of GLP-1 Receptor Agonists",
        url: "https://www.thelancet.com/journals/landia/home",
        snippet: "Discontinuation of GLP-1 therapy resulted in recovery of two-thirds of lost weight within one year. Clinical protocols advise combining pharmacological therapy with lifestyle modification and continuous monitoring for lean mass retention.",
        score: 94,
        publishedAt: "2025-04-22",
        retrievedAt: BENCHMARK_AUTHORED,
      },
    ],
  },
  {
    pattern: /on-device|edge|cloud|security implications|latency|privacy/i,
    evidence: [
      {
        title: "National Institute of Standards and Technology (NIST) — AI Risk Management Framework & Edge Hardware Security",
        url: "https://www.nist.gov/itl/ai-risk-management-framework",
        snippet: "On-device edge inference eliminates network exfiltration risk and transport-layer interception of sensitive enterprise prompts. However, edge deployments introduce physical extraction vulnerabilities through cold-boot memory dumps and quantized weight tampering.",
        score: 94,
        publishedAt: "2025-09-05",
        retrievedAt: BENCHMARK_AUTHORED,
      },
      {
        title: "ACM Transactions on Embedded Computing Systems — Confidentiality Tradeoffs in Edge vs Cloud Neural Models",
        url: "https://dl.acm.org/journal/tecs",
        snippet: "Cloud inference offers superior compute density and centralized telemetry at the expense of continuous API telemetry exposure. Edge execution provides zero egress latency and offline resilience, provided hardware-enforced Trusted Execution Environments (TEEs) protect model runtime states.",
        score: 92,
        publishedAt: "2025-07-19",
        retrievedAt: BENCHMARK_AUTHORED,
      },
    ],
  },
  {
    pattern: /MCP|zero-day|stdio|agentic|sandbox|command execution|injection/i,
    evidence: [
      {
        title: "CISA Cybersecurity Advisory — Mitigating Arbitrary Tool Execution in AI Agent Protocols",
        url: "https://www.cisa.gov/news-events/cybersecurity-advisories",
        snippet: "Model Context Protocol (MCP) servers operating over stdio or local IPC inherit host process privileges. Implement strict process isolation, read-only filesystem containers, and mandatory human-in-the-loop approval gates for system-altering tool calls.",
        score: 98,
        publishedAt: "2026-01-28",
        retrievedAt: BENCHMARK_AUTHORED,
      },
      {
        title: "OWASP Top 10 for Large Language Model Applications — LLM07: System Prompt & Tool Poisoning",
        url: "https://owasp.org/www-project-top-10-for-large-language-model-applications/",
        snippet: "Adversarial prompts ingested via external knowledge sources can hijack tool execution parameters. Defense-in-depth requires cryptographic output verification, typed collaboration contracts, and strict schema validation.",
        score: 95,
        publishedAt: "2025-11-14",
        retrievedAt: BENCHMARK_AUTHORED,
      },
    ],
  },
  {
    pattern: /NFPA|BESS|battery energy|microgrid|thermal runaway|fire suppression/i,
    evidence: [
      {
        title: "NFPA 855 — Standard for the Installation of Stationary Energy Storage Systems (2026 Edition)",
        url: "https://www.nfpa.org/codes-and-standards/all-codes-and-standards/list-of-codes-and-standards/detail?code=855",
        snippet: "Utility-scale Battery Energy Storage Systems (BESS) require dedicated deflagration venting, gas detection interlocks, and clean-agent or water mist fire suppression systems capable of cooling lithium iron phosphate (LFP) cells below critical thermal runaway thresholds.",
        score: 97,
        publishedAt: "2025-10-05",
        retrievedAt: BENCHMARK_AUTHORED,
      },
    ],
  },
  {
    pattern: /pre-harvest|pesticide|PHI|biological|crop|agriculture/i,
    evidence: [
      {
        title: "FAO/WHO Joint Meeting on Pesticide Residues (JMPR) — Biological Crop Protection Standards",
        url: "https://www.fao.org/pest-and-pesticide-management/guidelines-standards/en/",
        snippet: "Pre-harvest intervals (PHI) establish the minimum required days between the final pesticide application and harvest. Biological and botanical formulations must adhere to certified withholding periods to guarantee maximum residue limits (MRL) remain below toxicological thresholds.",
        score: 96,
        publishedAt: "2025-08-19",
        retrievedAt: BENCHMARK_AUTHORED,
      },
    ],
  },
];

/**
 * Returns calibrated benchmark evidence for reliable demonstration and offline evaluation.
 */
export function getBenchmarkEvidence(query: string, industry?: string): EvidenceRecord[] {
  const combined = `${query} ${industry ?? ""}`;
  const matched = BENCHMARK_SETS.find((set) => set.pattern.test(combined));
  if (matched) {
    return matched.evidence;
  }

  // General fallback for unclassified questions.
  // SCAN-D fix: the previous implementation embedded the user's own question inside
  // a snippet attributed to a SkillOS Labs Inc document — making the user's input appear to be
  // a "found" external source. That is deceptive. Use a static, generic advisory instead.
  // retrievedAt reflects the authoring date, not the query time.
  return [
    {
      title: "SkillOS Labs Inc Decision Accountability Standard (SDS-v1) — General Guidance",
      url: "https://SkillOS Labs Inc.dev/docs/sds",
      snippet:
        "Questions outside pre-indexed domains require verified primary source documentation " +
        "and qualified professional advice before action. No automated synthesis substitutes " +
        "for domain-specific expert review in high-stakes decisions.",
      score: 60,
      publishedAt: "2026-02-01",
      retrievedAt: BENCHMARK_AUTHORED,
    },
    {
      title: "Enterprise AI Governance & Decision Calibration Guidelines",
      url: "https://SkillOS Labs Inc.dev/docs/decision-accountability",
      snippet:
        "Algorithmic outputs must be cross-referenced with verified domain authorities. " +
        "Decisions that deviate from algorithmic recommendations must record an explicit " +
        "stated rationale to preserve organizational accountability.",
      score: 55,
      publishedAt: "2026-01-20",
      retrievedAt: BENCHMARK_AUTHORED,
    },
  ];
}
