import "server-only";

import fs from "node:fs";
import path from "node:path";
import type { EvidenceRecord } from "./grounded-types";

interface CuratedDocument {
  id: string;
  domain: string;
  title: string;
  primarySourceUrl: string;
  effectiveDate: string;
  fetchedAt: string;
  excerpt: string;
}

interface CuratedCorpusFile {
  documents?: CuratedDocument[];
}

const KENYA_REGULATORY_TRIGGER =
  /\b(kenya|kenyan|kra|etims|odpc|cbk|central bank of kenya|pocamla|mpesa|m-pesa|data protection act|employment act|tax procedures act|national payment system|value added tax act|vat act|income tax act|digital credit providers)\b/i;

let cachedDocs: CuratedDocument[] | null = null;

function resolveCorpusPath(): string | null {
  const candidates = [
    path.resolve(process.cwd(), "docs", "niche-sprint", "KENYA-CURATED-CORPUS.json"),
    path.resolve(process.cwd(), "..", "docs", "niche-sprint", "KENYA-CURATED-CORPUS.json"),
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) return candidate;
  }
  return null;
}

export function loadKenyaCuratedDocuments(): CuratedDocument[] {
  if (cachedDocs) return cachedDocs;
  const corpusPath = resolveCorpusPath();
  if (!corpusPath) return [];
  try {
    const parsed = JSON.parse(fs.readFileSync(corpusPath, "utf8")) as CuratedCorpusFile;
    cachedDocs = Array.isArray(parsed.documents) ? parsed.documents : [];
    return cachedDocs;
  } catch {
    return [];
  }
}

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9%]+/g, " ")
    .split(/\s+/)
    .filter((token) => token.length >= 2);
}

export function isKenyaRegulatoryQuery(question: string): boolean {
  return KENYA_REGULATORY_TRIGGER.test(question);
}

/**
 * Retrieves dated, primary-source-referenced Kenyan regulatory excerpts from
 * the curated corpus when the question targets Kenyan statutes or regulators.
 * Returns [] for general queries so standard web research handles them.
 */
export function retrieveKenyaCuratedEvidence(question: string, topK = 3): EvidenceRecord[] {
  if (!isKenyaRegulatoryQuery(question)) return [];
  const docs = loadKenyaCuratedDocuments();
  if (docs.length === 0) return [];

  const qTokens = new Set(tokenize(question));
  const scored = docs
    .map((doc) => {
      const haystack = `${doc.title} ${doc.domain} ${doc.excerpt}`.toLowerCase();
      let score = 0;
      for (const token of qTokens) {
        if (haystack.includes(token)) score += token.length >= 4 ? 2 : 1;
      }
      return { doc, score };
    })
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, topK);

  return scored.map(({ doc, score }) => ({
    title: doc.title,
    url: doc.primarySourceUrl,
    snippet: doc.excerpt,
    publishedAt: doc.effectiveDate,
    retrievedAt: doc.fetchedAt,
    score: Math.min(99, 75 + score),
  }));
}
