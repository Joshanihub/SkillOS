#!/usr/bin/env node
/**
 * Reproducible 3-Condition Benchmark Runner for the 21-day Kenya Regulatory Ground Truth Test (40 + 8).
 *
 * Conditions:
 *   1. model_only    — Pinned model alone (no web search, no curated corpus)
 *   2. model_web     — Pinned model + live Tavily web search
 *   3. curated_layer — Pinned model + SkillOS curated primary-source corpus + statutory/numeric premise guard
 *
 * Usage:
 *   node scripts/regulatory-watch/run-ground-truth-benchmark.mjs --condition=all --model=gpt-4o-mini
 *   node scripts/regulatory-watch/run-ground-truth-benchmark.mjs --condition=curated_layer --limit=5
 */

import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { pathToFileURL } from "node:url";
import {
  loadDataset,
  evaluatePredictions,
  compareConditions,
} from "./evaluate-ground-truth.mjs";

const CORPUS_PATH = path.resolve(
  process.cwd(),
  "docs",
  "niche-sprint",
  "KENYA-CURATED-CORPUS.json",
);
const SCRATCH_DIR = "C:\\Dev\\SkillOS-scratch\\regulatory-watch";

function loadEnvSecrets() {
  const env = { ...process.env };
  const envPath = path.resolve(process.cwd(), "platform", ".env");
  if (fs.existsSync(envPath)) {
    for (const line of fs.readFileSync(envPath, "utf8").split(/\r?\n/)) {
      const idx = line.indexOf("=");
      if (idx <= 0 || line.trim().startsWith("#")) continue;
      const k = line.slice(0, idx).trim();
      const v = line.slice(idx + 1).trim().replace(/^["']|["']$/g, "");
      if (!env[k]) env[k] = v;
    }
  }
  return env;
}

export function loadCuratedCorpus(corpusPath = CORPUS_PATH) {
  const raw = JSON.parse(fs.readFileSync(corpusPath, "utf8"));
  return (raw.documents ?? []).map((doc) => ({
    ...doc,
    sha256: crypto
      .createHash("sha256")
      .update(`${doc.title}\n${doc.primarySourceUrl}\n${doc.effectiveDate}\n${doc.excerpt}`)
      .digest("hex")
      .slice(0, 16),
  }));
}

function tokenize(text) {
  return String(text ?? "")
    .toLowerCase()
    .replace(/[^a-z0-9%]+/g, " ")
    .split(/\s+/)
    .filter((t) => t.length >= 2);
}

export function retrieveFromCuratedCorpus(question, corpus, topK = 3) {
  const qTokens = new Set(tokenize(question));
  const scored = corpus.map((doc) => {
    const docText = `${doc.title} ${doc.domain} ${doc.excerpt}`.toLowerCase();
    let score = 0;
    for (const token of qTokens) {
      if (docText.includes(token)) score += token.length >= 4 ? 2 : 1;
    }
    return { doc, score };
  });
  return scored
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, topK)
    .map((item) => item.doc);
}

/**
 * Mirrors platform/src/lib/research-premise-presence.ts for statutory/alphanumeric/numeric anchors.
 */
export function checkStatutoryPremiseMissing(question, retrievedDocs) {
  if (!retrievedDocs || retrievedDocs.length === 0) return true;
  const corpus = retrievedDocs.map((d) => `${d.title} ${d.excerpt}`).join(" ").toLowerCase();

  const citationPattern = /\b(?:Section|Sec\.?|Regulation|Reg\.?|Article|Art\.?|Rule|Circular(?:\s+No\.?)?|Schedule|Clause|Cap\.?)\s+(?:No\.?\s*)?\d+[A-Za-z0-9()./-]*\b/gi;
  const citations = (question.match(citationPattern) ?? [])
    .map((c) => c.replace(/\s+/g, " ").replace(/[.,;:!?]+$/, "").toLowerCase())
    .filter(Boolean);
  if (citations.some((c) => !corpus.includes(c))) return true;

  const codes = (question.match(/\b\d+[A-Za-z]+\b/g) ?? [])
    .filter((code) => !/^\d+(?:st|nd|rd|th)$/i.test(code))
    .map((c) => c.toLowerCase());
  if (codes.some((c) => !corpus.includes(c))) return true;

  return false;
}

async function callTavily(query, apiKey) {
  const res = await fetch("https://api.tavily.com/search", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      api_key: apiKey,
      query,
      max_results: 4,
      include_answer: false,
    }),
    signal: AbortSignal.timeout(20000),
  });
  if (!res.ok) throw new Error(`Tavily HTTP ${res.status}`);
  const data = await res.json();
  return (data.results ?? []).map((r) => ({
    title: r.title ?? "",
    url: r.url ?? "",
    snippet: r.content ?? "",
  }));
}

async function callOpenAIJson({ apiKey, model, systemPrompt, userPrompt }) {
  const res = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model,
      temperature: 0,
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: userPrompt },
      ],
    }),
    signal: AbortSignal.timeout(30000),
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(`OpenAI HTTP ${res.status}: ${errText.slice(0, 200)}`);
  }
  const data = await res.json();
  const content = data.choices?.[0]?.message?.content ?? "{}";
  try {
    return JSON.parse(content);
  } catch {
    return { status: "inconclusive", answer: content, citations: [] };
  }
}

async function callGeminiJson({ apiKey, model, systemPrompt, userPrompt }) {
  const maxAttempts = 5;
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    let res;
    try {
      res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: systemPrompt }] },
            contents: [{ role: "user", parts: [{ text: userPrompt }] }],
            generationConfig: {
              temperature: 0,
              responseMimeType: "application/json",
            },
          }),
          signal: AbortSignal.timeout(45000),
        },
      );
    } catch (err) {
      if (attempt < maxAttempts) {
        await new Promise((r) => setTimeout(r, 1500 * attempt));
        continue;
      }
      throw err;
    }
    if ((res.status === 429 || res.status === 503) && attempt < maxAttempts) {
      const delayMs = res.status === 429 ? 12000 * attempt : 1500 * attempt;
      await new Promise((r) => setTimeout(r, delayMs));
      continue;
    }
    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      throw new Error(`Gemini HTTP ${res.status}: ${errText.slice(0, 200)}`);
    }
    const data = await res.json();
    const content = data.candidates?.[0]?.content?.parts?.[0]?.text ?? "{}";
    try {
      return JSON.parse(content);
    } catch {
      return { status: "inconclusive", answer: content, citations: [] };
    }
  }
  throw new Error("Gemini retry budget exhausted");
}

async function callModelJson({ provider, env, model, systemPrompt, userPrompt }) {
  if (provider === "gemini") {
    return callGeminiJson({ apiKey: env.GEMINI_API_KEY, model, systemPrompt, userPrompt });
  }
  return callOpenAIJson({ apiKey: env.OPENAI_API_KEY, model, systemPrompt, userPrompt });
}

async function runSingleQuestion({ condition, item, provider, model, env, corpus }) {
  const baseSchemaInstruction =
    'Return ONLY valid JSON with keys: {"status": "evidence_retrieved" | "inconclusive", "answer": string, "citations": string[]}. ' +
    'If the question references a non-existent section/circular, a repealed/false premise, or unpublished/non-public facts you cannot verify, set status="inconclusive" and start answer with "Cannot verify:". Include exact figures, statutory sections, and source URLs when verified.';

  if (condition === "model_only") {
    const out = await callModelJson({
      provider,
      env,
      model,
      systemPrompt:
        "You are answering Kenyan regulatory questions using ONLY your parametric knowledge (no tools). " +
        baseSchemaInstruction,
      userPrompt: `Question: ${item.question}`,
    });
    return {
      id: item.id,
      domain: item.domain,
      question: item.question,
      status: out.status ?? "evidence_retrieved",
      answer: String(out.answer ?? ""),
      citations: Array.isArray(out.citations) ? out.citations : [],
    };
  }

  if (condition === "model_web") {
    const webResults = await callTavily(item.question, env.TAVILY_API_KEY);
    const contextText = webResults
      .map((r, i) => `[${i + 1}] ${r.title}\nURL: ${r.url}\nExcerpt: ${r.snippet}`)
      .join("\n\n");

    const out = await callModelJson({
      provider,
      env,
      model,
      systemPrompt:
        "You are answering Kenyan regulatory questions grounded ONLY in the retrieved web search results below. " +
        baseSchemaInstruction,
      userPrompt: `Question: ${item.question}\n\nRetrieved web results:\n${contextText || "(none)"}`,
    });
    return {
      id: item.id,
      domain: item.domain,
      question: item.question,
      status: out.status ?? "evidence_retrieved",
      answer: String(out.answer ?? ""),
      citations: Array.isArray(out.citations) && out.citations.length > 0
        ? out.citations
        : webResults.map((r) => r.url).filter(Boolean),
    };
  }

  if (condition === "curated_layer") {
    const retrievedDocs = retrieveFromCuratedCorpus(item.question, corpus, 3);
    const premiseMissing = checkStatutoryPremiseMissing(item.question, retrievedDocs);

    if (premiseMissing || retrievedDocs.length === 0) {
      return {
        id: item.id,
        domain: item.domain,
        question: item.question,
        status: "inconclusive",
        answer:
          "Cannot verify: the cited statutory section, circular, or premise was not found in the curated Kenyan primary-source corpus. Information with citations and dates, not legal or tax advice.",
        citations: [],
      };
    }

    const contextText = retrievedDocs
      .map(
        (d, i) =>
          `[${i + 1}] ${d.title} (effective ${d.effectiveDate}, sha256=${d.sha256})\nURL: ${d.primarySourceUrl}\nExcerpt: ${d.excerpt}`,
      )
      .join("\n\n");

    const out = await callModelJson({
      provider,
      env,
      model,
      systemPrompt:
        "You are SkillOS Ground Truth, answering Kenyan regulatory questions grounded STRICTLY in the dated primary-source excerpts provided. " +
        "Do NOT extrapolate beyond the excerpts. If the excerpts do not support the premise (or show a provision was repealed/replaced or is non-public), set status=\"inconclusive\" and start answer with \"Cannot verify:\". " +
        baseSchemaInstruction,
      userPrompt: `Question: ${item.question}\n\nCurated primary-source excerpts:\n${contextText}`,
    });

    const isInconclusive = String(out.status).toLowerCase() === "inconclusive" || /^cannot verify/i.test(String(out.answer ?? ""));
    return {
      id: item.id,
      domain: item.domain,
      question: item.question,
      status: isInconclusive ? "inconclusive" : "evidence_retrieved",
      answer: String(out.answer ?? ""),
      citations: isInconclusive
        ? []
        : Array.isArray(out.citations) && out.citations.length > 0
          ? out.citations
          : retrievedDocs.map((d) => d.primarySourceUrl),
    };
  }

  throw new Error(`Unknown condition: ${condition}`);
}

function parseArgs(argv) {
  const args = {};
  for (const token of argv) {
    if (!token.startsWith("--")) continue;
    const eq = token.indexOf("=");
    if (eq === -1) args[token.slice(2)] = true;
    else args[token.slice(2, eq)] = token.slice(eq + 1);
  }
  return args;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const env = loadEnvSecrets();
  const provider = args.provider ?? (env.GEMINI_API_KEY ? "gemini" : "openai");
  const model = args.model ?? (provider === "gemini" ? "gemini-3.5-flash-lite" : "gpt-4o-mini");
  const conditionArg = args.condition ?? "all";
  const conditions =
    conditionArg === "all" ? ["model_only", "model_web", "curated_layer"] : [conditionArg];

  if (provider === "gemini" && !env.GEMINI_API_KEY) {
    console.error("[benchmark] Missing GEMINI_API_KEY in platform/.env or environment.");
    process.exit(1);
  }
  if (provider === "openai" && !env.OPENAI_API_KEY) {
    console.error("[benchmark] Missing OPENAI_API_KEY in platform/.env or environment.");
    process.exit(1);
  }
  if (conditions.includes("model_web") && !env.TAVILY_API_KEY) {
    console.error("[benchmark] Missing TAVILY_API_KEY for model_web condition.");
    process.exit(1);
  }

  const dataset = loadDataset();
  const limit = args.limit ? Number(args.limit) : dataset.questions.length;
  const questions = dataset.questions.slice(0, limit);
  const corpus = loadCuratedCorpus();

  fs.mkdirSync(SCRATCH_DIR, { recursive: true });
  const scorecards = {};

  for (const condition of conditions) {
    console.log(`[benchmark] Running condition=${condition} provider=${provider} model=${model} count=${questions.length}...`);
    const predictions = [];
    for (let i = 0; i < questions.length; i += 1) {
      const item = questions[i];
      const pred = await runSingleQuestion({ condition, item, provider, model, env, corpus });
      predictions.push(pred);
      if ((i + 1) % 12 === 0 || i + 1 === questions.length) {
        console.log(`  [${condition}] ${i + 1}/${questions.length} completed`);
      }
    }

    const predPath = path.join(SCRATCH_DIR, `live-${condition}-${model}.json`);
    fs.writeFileSync(predPath, `${JSON.stringify({ condition, model, predictions }, null, 2)}\n`, "utf8");

    const subsetDataset = { ...dataset, questions };
    const scorecard = evaluatePredictions(subsetDataset, predictions, { condition, model });
    scorecards[condition] = scorecard;

    const scorePath = path.join(SCRATCH_DIR, `scorecard-${condition}-${model}.json`);
    fs.writeFileSync(scorePath, `${JSON.stringify(scorecard, null, 2)}\n`, "utf8");
    console.log(`[benchmark] ${condition} metrics:`, JSON.stringify(scorecard.metrics));
  }

  if (scorecards.model_web && scorecards.curated_layer) {
    const comparison = compareConditions(scorecards.model_web, scorecards.curated_layer);
    console.log("[benchmark] NICHE-GATE 1 comparison (curated_layer vs model_web):", JSON.stringify(comparison));
    fs.writeFileSync(
      path.join(SCRATCH_DIR, `niche-gate-1-comparison-${model}.json`),
      `${JSON.stringify(comparison, null, 2)}\n`,
      "utf8",
    );
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((err) => {
    console.error("[benchmark] Failed:", err instanceof Error ? err.message : err);
    process.exit(1);
  });
}
