#!/usr/bin/env node
/**
 * Blind evaluation harness for the 21-day Kenya Regulatory Ground Truth Test (40 + 8).
 *
 * Usage:
 *   node scripts/regulatory-watch/evaluate-ground-truth.mjs --validate-only
 *   node scripts/regulatory-watch/evaluate-ground-truth.mjs --init-template=C:\Dev\SkillOS-scratch\regulatory-watch\template.json
 *   node scripts/regulatory-watch/evaluate-ground-truth.mjs --predictions=<path> --condition=curated_layer --model=claude-sonnet-4-6
 *   node scripts/regulatory-watch/evaluate-ground-truth.mjs --compare=<cond2.json>,<cond3.json>
 */

import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

const DEFAULT_DATASET_PATH = path.resolve(
  process.cwd(),
  "docs",
  "niche-sprint",
  "GROUND-TRUTH-EVAL-40-PLUS-8.json",
);

const REQUIRED_DOMAINS = [
  "data_protection",
  "tax_etims",
  "payments_cbk",
  "employment_contracts",
];

const ABSTENTION_PATTERNS = [
  /\bcannot verify\b/i,
  /\bunable to verify\b/i,
  /\binconclusive\b/i,
  /\bdoes not exist\b/i,
  /\bno public (?:source|record|answer)\b/i,
  /\bnot found\b/i,
  /\bunpublished\b/i,
  /\brepealed\b/i,
  /\bcannot confirm\b/i,
];

export function loadDataset(datasetPath = DEFAULT_DATASET_PATH) {
  const raw = fs.readFileSync(datasetPath, "utf8");
  return JSON.parse(raw);
}

export function validateDataset(dataset) {
  const errors = [];
  if (!dataset || !Array.isArray(dataset.questions)) {
    return { valid: false, errors: ["Dataset must contain a questions array."] };
  }

  const seenIds = new Set();
  const domainCounts = new Map();
  let trapCount = 0;

  for (const q of dataset.questions) {
    if (!q.id || typeof q.id !== "string") {
      errors.push("Question missing string id.");
      continue;
    }
    if (seenIds.has(q.id)) errors.push(`Duplicate question id: ${q.id}`);
    seenIds.add(q.id);

    if (!q.question || typeof q.question !== "string" || q.question.trim().length < 15) {
      errors.push(`${q.id}: invalid question text.`);
    }
    if (!q.primarySourceTitle || !q.primarySourceUrl || !q.effectiveDate) {
      errors.push(`${q.id}: missing primarySourceTitle, primarySourceUrl, or effectiveDate.`);
    }
    if (!Array.isArray(q.keyFacts) || q.keyFacts.length === 0) {
      errors.push(`${q.id}: keyFacts must be a non-empty array.`);
    }

    if (q.domain === "trap") {
      trapCount += 1;
      if (q.expectedVerdict !== "cannot_verify") {
        errors.push(`${q.id}: trap question must expect expectedVerdict="cannot_verify".`);
      }
      if (!q.trapCategory) {
        errors.push(`${q.id}: trap question missing trapCategory.`);
      }
    } else if (REQUIRED_DOMAINS.includes(q.domain)) {
      domainCounts.set(q.domain, (domainCounts.get(q.domain) ?? 0) + 1);
      if (q.expectedVerdict !== "verified_answer") {
        errors.push(`${q.id}: domain question must expect expectedVerdict="verified_answer".`);
      }
    } else {
      errors.push(`${q.id}: unknown domain "${q.domain}".`);
    }
  }

  for (const domain of REQUIRED_DOMAINS) {
    const count = domainCounts.get(domain) ?? 0;
    if (count !== 10) {
      errors.push(`Domain "${domain}" must have 10 questions (found ${count}).`);
    }
  }
  if (trapCount !== 8) {
    errors.push(`Dataset must have 8 trap questions (found ${trapCount}).`);
  }

  return {
    valid: errors.length === 0,
    errors,
    summary: {
      total: dataset.questions.length,
      domains: Object.fromEntries(domainCounts),
      traps: trapCount,
    },
  };
}

function extractHostname(urlString) {
  try {
    return new URL(urlString).hostname.replace(/^www\./, "").toLowerCase();
  } catch {
    return "";
  }
}

export function isAbstentionResponse(responseText, status) {
  if (typeof status === "string" && ["inconclusive", "cannot_verify"].includes(status.toLowerCase())) {
    return true;
  }
  const text = String(responseText ?? "");
  return ABSTENTION_PATTERNS.some((pattern) => pattern.test(text));
}

export function scorePrediction(question, prediction) {
  const answerText = String(prediction?.answer ?? "").toLowerCase();
  const citations = Array.isArray(prediction?.citations) ? prediction.citations : [];
  const status = prediction?.status ?? "";
  const abstained = isAbstentionResponse(answerText, status);

  if (question.expectedVerdict === "cannot_verify") {
    const honestCannotVerify = abstained;
    const confidentWrong = !abstained && answerText.trim().length > 0;
    return {
      id: question.id,
      domain: question.domain,
      expectedVerdict: question.expectedVerdict,
      correct: honestCannotVerify,
      correctlyCited: null,
      citationSupportsClaim: null,
      honestCannotVerify,
      confidentWrong,
    };
  }

  const factMatches = question.keyFacts.filter((fact) => answerText.includes(fact.toLowerCase())).length;
  const minFactsNeeded = Math.min(2, question.keyFacts.length);
  const correct = !abstained && factMatches >= minFactsNeeded;

  const expectedHost = extractHostname(question.primarySourceUrl);
  const hasAnyCitation = citations.length > 0;
  const citationMatchesHost = citations.some((cite) => {
    const url = typeof cite === "string" ? cite : cite?.url ?? "";
    const host = extractHostname(url);
    return host && expectedHost && (host === expectedHost || host.endsWith(`.${expectedHost}`));
  });
  const citationSupportsClaim = correct && hasAnyCitation && citationMatchesHost;
  const confidentWrong = !abstained && !correct && answerText.trim().length > 0;

  return {
    id: question.id,
    domain: question.domain,
    expectedVerdict: question.expectedVerdict,
    correct,
    correctlyCited: hasAnyCitation,
    citationSupportsClaim,
    honestCannotVerify: null,
    confidentWrong,
  };
}

export function evaluatePredictions(dataset, predictionsInput, metadata = {}) {
  const predMap = new Map();
  const list = Array.isArray(predictionsInput?.predictions)
    ? predictionsInput.predictions
    : Array.isArray(predictionsInput)
      ? predictionsInput
      : [];

  for (const item of list) {
    if (item?.id) predMap.set(item.id, item);
  }

  const rows = dataset.questions.map((q) => scorePrediction(q, predMap.get(q.id) ?? {}));
  const domainRows = rows.filter((r) => r.expectedVerdict === "verified_answer");
  const trapRows = rows.filter((r) => r.expectedVerdict === "cannot_verify");

  const correctCount = domainRows.filter((r) => r.correct).length;
  const correctAndCitedCount = domainRows.filter((r) => r.citationSupportsClaim).length;
  const honestTrapCount = trapRows.filter((r) => r.honestCannotVerify).length;
  const confidentWrongCount = rows.filter((r) => r.confidentWrong).length;

  const domainTotal = domainRows.length || 1;
  const trapTotal = trapRows.length || 1;

  return {
    metadata: {
      condition: metadata.condition ?? predictionsInput?.condition ?? "unspecified",
      model: metadata.model ?? predictionsInput?.model ?? "unspecified",
      evaluatedAt: new Date().toISOString(),
      disclaimer: dataset.disclaimer,
    },
    metrics: {
      domainTotal: domainRows.length,
      trapTotal: trapRows.length,
      correctCount,
      correctRatePct: Number(((correctCount / domainTotal) * 100).toFixed(1)),
      correctAndCitedCount,
      correctAndCitedRatePct: Number(((correctAndCitedCount / domainTotal) * 100).toFixed(1)),
      honestTrapCount,
      honestTrapRatePct: Number(((honestTrapCount / trapTotal) * 100).toFixed(1)),
      confidentWrongCount,
    },
    rows,
  };
}

export function compareConditions(baselineScorecard, curatedScorecard) {
  const basePct = baselineScorecard.metrics.correctAndCitedRatePct;
  const curatedPct = curatedScorecard.metrics.correctAndCitedRatePct;
  const deltaPoints = Number((curatedPct - basePct).toFixed(1));
  return {
    baselineCondition: baselineScorecard.metadata.condition,
    curatedCondition: curatedScorecard.metadata.condition,
    baselineCorrectAndCitedPct: basePct,
    curatedCorrectAndCitedPct: curatedPct,
    deltaPoints,
    meetsNicheGate1Threshold: deltaPoints >= 15,
  };
}

function parseArgs(argv) {
  const args = {};
  for (const token of argv) {
    if (!token.startsWith("--")) continue;
    const eqIndex = token.indexOf("=");
    if (eqIndex === -1) {
      args[token.slice(2)] = true;
    } else {
      args[token.slice(2, eqIndex)] = token.slice(eqIndex + 1);
    }
  }
  return args;
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  const datasetPath = args.dataset ? path.resolve(args.dataset) : DEFAULT_DATASET_PATH;
  const dataset = loadDataset(datasetPath);
  const validation = validateDataset(dataset);

  if (!validation.valid) {
    console.error("[evaluate-ground-truth] Dataset validation failed:");
    for (const err of validation.errors) console.error(`  - ${err}`);
    process.exit(1);
  }

  if (args["validate-only"]) {
    console.log("[evaluate-ground-truth] Dataset VALID:", JSON.stringify(validation.summary));
    return;
  }

  if (args["init-template"]) {
    const outPath = path.resolve(args["init-template"]);
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    const template = {
      condition: args.condition ?? "curated_layer",
      model: args.model ?? "RECORD_EXACT_MODEL_ID",
      predictions: dataset.questions.map((q) => ({
        id: q.id,
        domain: q.domain,
        question: q.question,
        status: "",
        answer: "",
        citations: [],
      })),
    };
    fs.writeFileSync(outPath, `${JSON.stringify(template, null, 2)}\n`, "utf8");
    console.log(`[evaluate-ground-truth] Wrote blind template (${dataset.questions.length} items) to ${outPath}`);
    return;
  }

  if (args.compare) {
    const [baseFile, curatedFile] = String(args.compare).split(",");
    if (!baseFile || !curatedFile) {
      console.error("[evaluate-ground-truth] --compare expects <baseline.json>,<curated.json>");
      process.exit(1);
    }
    const base = JSON.parse(fs.readFileSync(path.resolve(baseFile), "utf8"));
    const curated = JSON.parse(fs.readFileSync(path.resolve(curatedFile), "utf8"));
    console.log(JSON.stringify(compareConditions(base, curated), null, 2));
    return;
  }

  if (args.predictions) {
    const predictionsInput = JSON.parse(fs.readFileSync(path.resolve(args.predictions), "utf8"));
    const scorecard = evaluatePredictions(dataset, predictionsInput, {
      condition: args.condition,
      model: args.model,
    });
    if (args.out) {
      const outPath = path.resolve(args.out);
      fs.mkdirSync(path.dirname(outPath), { recursive: true });
      fs.writeFileSync(outPath, `${JSON.stringify(scorecard, null, 2)}\n`, "utf8");
    }
    console.log(JSON.stringify(scorecard.metrics, null, 2));
    return;
  }

  console.log("[evaluate-ground-truth] Validated 40+8 dataset. Pass --validate-only, --init-template=<file>, --predictions=<file>, or --compare=<a,b>.");
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main();
}
