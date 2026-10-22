import { execFileSync, execSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { prisma } from "./prisma";
import { publishChangelogUpdateEvents } from "./changelog-update-events";

export type ChangeType = "FEATURE" | "FIX" | "SECURITY" | "BREAKING" | "IMPROVEMENT" | "GOVERNANCE" | "DOCS";
export type ChangelogVisibility = "PUBLIC" | "INTERNAL";
export type ChangelogSource = "MANUAL" | "AUTO_SYNC";

/**
 * Only sensitive embargoes or items explicitly marked [INTERNAL] are auto-classified as INTERNAL.
 * Public governance, features, fixes, and docs appear on the public changelog page.
 */
const INTERNALLY_VISIBLE_TYPES: ReadonlySet<ChangeType> = new Set([]);

export interface ParsedCommit {
  hash: string;
  type: ChangeType;
  title: string;
  description: string;
  affectedSections: string[];
  repairRef?: string;
  buildRef?: string;
  isBreaking: boolean;
  date: Date;
  /** Derived from type: SECURITY and GOVERNANCE default to INTERNAL. */
  visibility: ChangelogVisibility;
}

export interface AutoChangelogResult {
  dryRun: boolean;
  totalFound: number;
  newEntriesCount: number;
  skippedCount: number;
  /** Counts how many entries were assigned INTERNAL visibility (hidden from public). */
  hiddenCount: number;
  entries: {
    version: string;
    type: ChangeType;
    title: string;
    isBreaking: boolean;
    commitHash?: string;
    affectedSections: string[];
    visibility: ChangelogVisibility;
  }[];
}

/** Map conventional commit prefixes to ChangeType */
function mapPrefixToChangeType(prefix: string): ChangeType {
  const p = prefix.toLowerCase();
  if (p === "feat") return "FEATURE";
  if (p === "fix" || p === "bugfix") return "FIX";
  if (p === "sec" || p === "security") return "SECURITY";
  if (p === "perf" || p === "refactor" || p === "optimize") return "IMPROVEMENT";
  if (p === "docs") return "DOCS";
  if (p === "chore" || p === "gov" || p === "governance") return "GOVERNANCE";
  return "IMPROVEMENT";
}

/** Extract build reference like [BQ-01], [BUILD T], etc. */
function extractBuildRef(text: string): string | undefined {
  const match = text.match(/\[(BQ-\d+|BUILD\s+[A-Z0-9]+|PHASE-[\d.]+)\]/i);
  return match ? match[1] : undefined;
}

/** Extract repair reference like [REPAIR-X], MID v12, etc. */
function extractRepairRef(text: string): string | undefined {
  const match = text.match(/\[(REPAIR[-\s]\w+|MID\s+v\d+)\]/i);
  return match ? match[1] : undefined;
}

/** Parse a raw commit message into a structured changelog candidate */
export function parseCommitMessage(hash: string, rawSubject: string, rawBody: string = "", date: Date = new Date()): ParsedCommit | null {
  const subject = rawSubject.trim();
  if (!subject) return null;

  // Ignore internal merge commits, bump commits, or initial setup
  if (/^merge\b/i.test(subject) || /^chore\(release\):/i.test(subject)) {
    return null;
  }

  // Regex matching: feat(platform): description or fix!: description
  const match = subject.match(/^([a-zA-Z0-9_-]+)(?:\(([^)]+)\))?(!)?:\s*(.+)$/);

  let type: ChangeType = "IMPROVEMENT";
  let affectedSections: string[] = [];
  let isBreaking = false;
  let isSensitiveChange = false;
  let title = subject;

  if (match) {
    const rawType = match[1];
    const rawScope = match[2];
    const rawExclamation = match[3];
    const rawDesc = match[4];

    type = mapPrefixToChangeType(rawType);
    isSensitiveChange = type === "SECURITY" || type === "GOVERNANCE";
    if (rawExclamation === "!" || rawBody.includes("BREAKING CHANGE:")) {
      isBreaking = true;
      type = "BREAKING";
    }

    if (rawScope) {
      affectedSections = rawScope
        .split(",")
        .map((s) => s.trim().toLowerCase().replace(/[^a-z0-9_-]/g, ""))
        .filter(Boolean);
    }

    title = rawDesc.trim();
    // Capitalize first letter of title
    if (title.length > 0) {
      title = title.charAt(0).toUpperCase() + title.slice(1);
    }
  } else {
    // Fallback: heuristic detection if no conventional prefix
    if (/fix\b/i.test(subject)) type = "FIX";
    else if (/feat|add\b/i.test(subject)) type = "FEATURE";
    else if (/security|vuln/i.test(subject)) type = "SECURITY";
    else if (/\b(?:governance|gov)\b/i.test(subject)) type = "GOVERNANCE";
    isSensitiveChange = type === "SECURITY" || type === "GOVERNANCE";
  }

  const combined = `${rawSubject}\n${rawBody}`;
  const buildRef = extractBuildRef(combined);
  const repairRef = extractRepairRef(combined);

  // Default section if none found
  if (affectedSections.length === 0) {
    if (/connector/i.test(title)) affectedSections.push("connectors");
    else if (/dashboard/i.test(title)) affectedSections.push("dashboard");
    else if (/workflow/i.test(title)) affectedSections.push("workflows");
    else if (/skill/i.test(title)) affectedSections.push("skills");
    else if (/ide|mcp/i.test(title)) affectedSections.push("ide");
    else affectedSections.push("platform");
  }

  const description = rawBody.trim() ? `${title}\n\n${rawBody.trim()}` : title;

  const isInternal = isSensitiveChange ||
    /\[internal\]|\[embargo\]|vulnerability|secret/i.test(subject) ||
    /\[internal\]|\[embargo\]/i.test(rawBody);

  return {
    hash: hash.trim(),
    type,
    title: title.slice(0, 180),
    description: description.slice(0, 8000),
    affectedSections,
    repairRef,
    buildRef,
    isBreaking,
    date,
    visibility: isInternal ? "INTERNAL" : "PUBLIC",
  };
}

function resolveGitCwd(): string {
  let cur = process.cwd();
  for (let i = 0; i < 5; i++) {
    if (fs.existsSync(path.join(cur, ".git"))) {
      return cur;
    }
    const parent = path.dirname(cur);
    if (parent === cur) break;
    cur = parent;
  }
  return process.cwd();
}

/** Returns true if the git binary is accessible in the current runtime environment. */
export function isGitAvailable(): boolean {
  try {
    execFileSync("git", ["--version"], { stdio: "ignore", timeout: 2000 });
    return true;
  } catch {
    return false;
  }
}

/** Read recent commits from local git repository */
export function getRecentGitCommits(maxCount: number = 20): ParsedCommit[] {
  try {
    const gitCwd = resolveGitCwd();
    const count = Math.max(1, Math.min(maxCount, 100));

    // Format: hash%x1fsubject%x1fbody%x1fdate%x1e
    const output = execFileSync(
      "git",
      ["log", "-n", String(count), "--pretty=format:%H%x1f%s%x1f%b%x1f%aI%x1e"],
      { encoding: "utf-8", cwd: gitCwd, stdio: ["ignore", "pipe", "ignore"], timeout: 6000 }
    );

    const records = output.split("\x1e").map((r) => r.trim()).filter(Boolean);
    const parsed: ParsedCommit[] = [];

    for (const record of records) {
      const parts = record.split("\x1f");
      if (parts.length >= 2) {
        const hash = parts[0]?.trim();
        const subject = parts[1]?.trim();
        const body = parts[2]?.trim() || "";
        const dateStr = parts[3]?.trim();
        const date = dateStr ? new Date(dateStr) : new Date();

        if (hash && subject) {
          const item = parseCommitMessage(hash, subject, body, date);
          if (item) parsed.push(item);
        }
      }
    }

    return parsed;
  } catch (error) {
    console.warn("[changelog-auto] Git execution failed or git not available:", error instanceof Error ? error.message : "unknown");
    return [];
  }
}

/** Automatically sync recent git commits into database as changelog entries */
export async function syncChangelogFromGit(options: {
  maxCommits?: number;
  releaseVersion?: string;
  dryRun?: boolean;
} = {}): Promise<AutoChangelogResult> {
  const { maxCommits = 20, dryRun = false } = options;

  let version: string = "1.4.0";
  if (options.releaseVersion && /^v?\d+\.\d+\.\d+/.test(options.releaseVersion)) {
    version = options.releaseVersion;
  } else {
    try {
      const pkg = require("../../package.json");
      if (typeof pkg?.version === "string" && /^v?\d+\.\d+\.\d+/.test(pkg.version)) {
        version = pkg.version;
      }
    } catch {
      version = process.env.npm_package_version || "1.4.0";
    }
  }

  const effectiveVersion: string = version;

  const commits = getRecentGitCommits(maxCommits);

  if (commits.length === 0) {
    // Detect if git is unavailable (Vercel / serverless) vs simply no matching commits
    const gitAvailable = isGitAvailable();
    return {
      dryRun,
      totalFound: 0,
      newEntriesCount: 0,
      skippedCount: 0,
      hiddenCount: 0,
      entries: [],
      ...(gitAvailable
        ? { friendlyMessage: "No parseable conventional commits found in the last scanned range." }
        : { friendlyMessage: "Git is not available in this environment (Vercel serverless). Auto-sync reads from the DATABASE_URL-backed changelog only. Use the manual entry form to record changes, or trigger the sync from a local environment with git access." }),
    };
  }

  const hasDatabaseUrl = Boolean(process.env.DATABASE_URL && process.env.DATABASE_URL.trim());

  let existingHashSet = new Set<string>();

  if (hasDatabaseUrl) {
    try {
      // Find existing hashes in database to prevent duplication
      const existingEntries = await prisma.changelogEntry.findMany({
        where: {
          commitHash: { in: commits.map((c) => c.hash) },
        },
        select: { commitHash: true },
      });
      existingHashSet = new Set(existingEntries.map((e) => e.commitHash).filter(Boolean) as string[]);
    } catch (dbErr) {
      console.warn("[changelog-auto] Warning: Failed to query existing changelog entries from database:", dbErr);
    }
  } else {
    console.warn("[changelog-auto] DATABASE_URL is not set or empty. Operating in memory-only mode without database persistence.");
  }

  const newCommits = commits.filter((c) => !existingHashSet.has(c.hash));
  const skippedCount = commits.length - newCommits.length;

  if (dryRun || newCommits.length === 0) {
    return {
      dryRun,
      totalFound: commits.length,
      newEntriesCount: newCommits.length,
      skippedCount,
      hiddenCount: newCommits.filter((c) => c.visibility === "INTERNAL").length,
      entries: newCommits.map((c) => ({
        version: effectiveVersion,
        type: c.type,
        title: c.title,
        isBreaking: c.isBreaking,
        commitHash: c.hash,
        affectedSections: c.affectedSections,
        visibility: c.visibility,
      })),
    };
  }

  if (!hasDatabaseUrl) {
    return {
      dryRun: true,
      totalFound: commits.length,
      newEntriesCount: newCommits.length,
      skippedCount,
      hiddenCount: newCommits.filter((c) => c.visibility === "INTERNAL").length,
      entries: newCommits.map((c) => ({
        version: effectiveVersion,
        type: c.type,
        title: c.title,
        isBreaking: c.isBreaking,
        commitHash: c.hash,
        affectedSections: c.affectedSections,
        visibility: c.visibility,
      })),
    };
  }

  // Write new entries to database
  const created = [];
  for (const c of newCommits) {
    try {
      const entry = await prisma.$transaction(async (transaction) => {
        const createdEntry = await transaction.changelogEntry.create({
          data: {
            version: effectiveVersion,
            releaseDate: c.date,
            type: c.type,
            title: c.title,
            description: c.description,
            affectedSections: c.affectedSections,
            repairRef: c.repairRef,
            buildRef: c.buildRef,
            isBreaking: c.isBreaking,
            commitHash: c.hash,
            // SECURITY and GOVERNANCE are always INTERNAL until an operator explicitly promotes them.
            visibility: c.visibility,
            source: "AUTO_SYNC",
          },
        });
        await publishChangelogUpdateEvents(transaction, createdEntry, "AUTO_SYNC");
        return createdEntry;
      });
      created.push({
        version: entry.version,
        type: entry.type as ChangeType,
        title: entry.title,
        isBreaking: entry.isBreaking,
        commitHash: entry.commitHash || undefined,
        affectedSections: entry.affectedSections,
        visibility: (entry.visibility ?? "PUBLIC") as ChangelogVisibility,
      });
    } catch (err) {
      console.error(`[changelog-auto] Failed to write entry for commit ${c.hash.slice(0, 7)}:`, err);
    }
  }

  return {
    dryRun: false,
    totalFound: commits.length,
    newEntriesCount: created.length,
    skippedCount,
    hiddenCount: created.filter((e) => e.visibility === "INTERNAL").length,
    entries: created,
  };
}
