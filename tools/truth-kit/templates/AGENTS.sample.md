# Agent Truth Protocol & Guardrails

This document defines non-negotiable operational rules for all AI coding agents operating on this repository.

## 1. Evidence Requirement
- **Any factual claim requires a saved evidence path.**
- `Output not saved = not run.` Never make claims about commands you did not run and persist via an evidence runner.
- Never invent numbers or guess tool/route/page counts.

## 2. Facts Registry as Single Source of Truth
- Consult `docs/facts.json` before quoting any system count.
- Run `node scripts/facts-check.mjs` to verify facts against the current codebase and deployment.
- Never use stale numbers from historical reports or previous assistant replies.

## 3. Discrepancy & Contradiction Settlement
- When your measurement contradicts an earlier statement:
  1. State the earlier claim explicitly.
  2. State your fresh measurement.
  3. Cite the exact reproducible command and evidence path that settles it.

## 4. Deletion & Cleanup Discipline
- **NEVER delete files without running `scripts/cleanup-guard.mjs <paths...>`.**
- Flagged files (recent files < 60 days, referenced files, or planning docs with TODO/PLAN/ROADMAP/REDESIGN/DESIGN/BACKLOG/QUEUE) must NEVER be deleted without explicit instruction.

## 5. Database & Environment Isolation
- **NEVER run a database script without an explicit `--target=prod|temp|local`.**
- All database operations are strictly mediated by target environment guards.
- Target hosts are validated against `docs/environments.json` before any network connection is opened.
- Mismatched hosts are refused immediately.
- Production database writes require dual-confirmation: `--apply` AND `CONFIRM_PROD=yes`.

## 6. Guarded Claims & Editorial Boundaries
- Never use words from `docs/guarded-claims.json` (`certified`, `compliant`, `secure`, `SOC 2`, `ISO`, `audited`, `verified`, `0%`, `100%`, `enterprise-grade`, `threshold`, `zero-knowledge`) in public surfaces without an explicit verified claim annotation.
- Run `npm run claims:check` to verify before proposing public copy.
