# SkillOS Agent Truth Protocol & Guardrails

This document defines non-negotiable operational rules for all AI coding agents (Antigravity, Gemini, Claude, Codex) operating on the SkillOS repository.

## 1. Evidence Requirement
- **Any factual claim requires a saved evidence path.**
- `Output not saved = not run.` Never make claims about commands you did not run and persist via `node scripts/evidence-run.mjs <label> -- <command>`.
- Never invent numbers or guess tool/skill/route/page counts.

## 2. Facts Registry as Single Source of Truth
- Consult `docs/facts.json` before quoting any system count (skills, tools, routes, pages, models, migrations).
- Run `node scripts/facts-check.mjs` to verify facts against the current codebase and deployment.
- Never use stale numbers from historical reports or previous assistant replies.

## 3. Discrepancy & Contradiction Settlement
- When your measurement contradicts an earlier statement (by Claude, another agent, or yourself), you must:
  1. State the earlier claim explicitly.
  2. State your fresh measurement.
  3. Cite the exact reproducible command and evidence path that settles it.

## 4. Deletion & Cleanup Discipline
- **NEVER delete files without running `scripts/cleanup-guard.mjs <paths...>`.**
- Flagged files (recent files < 60 days, referenced files, or planning docs with TODO/PLAN/ROADMAP/REDESIGN/DESIGN/BACKLOG/QUEUE) must NEVER be deleted without Joshua's explicit instruction.
- Any `chore: cleanup` commit must include the cleanup-guard's output in its commit message.

## 5. Database & Environment Isolation
- **NEVER run a database script without an explicit `--target=prod|temp|local`.**
- All database operations are strictly mediated by `scripts/lib/target.mjs`.
- Target hosts are validated against `docs/environments.json` before any network connection is opened.
- Mismatched hosts are refused immediately.
- Local `.env` points to the temporary/testing Neon database (`ep-square-poetry`).
- Production database (`ep-silent-morning`) writes require dual-confirmation: `--apply` AND `CONFIRM_PROD=yes`.
- **NEVER touch production without Joshua's explicit confirmation in this specific session.**

## 6. Guarded Claims & Editorial Boundaries
- Never use words from `docs/guarded-claims.json` (`certified`, `compliant`, `secure`, `SOC 2`, `ISO`, `audited`, `verified`, `0%`, `100%`, `enterprise-grade`, `threshold`, `zero-knowledge`) in public surfaces without an explicit `claim:<ledger-row-id>` annotation pointing to an EXECUTED/VERIFIED row in `IMPLEMENTATION_LEDGER.md` with a passing manifest receipt.
- Run `npm run claims:check` to verify before proposing public copy.
