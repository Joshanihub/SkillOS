---
name: Changelog and Project Updates Specification
description: Governance standard for recording updates in the changelog, displaying releases, and maintaining codebase-wide truthfulness without stale claims or technical debt.
---

# SkillOS Specification: Changelog Governance & Global Update Consistency

> **Rule for all agents and contributors:** Read and follow this specification on every task that modifies platform features, runtime systems, registry skills, or documentation.

---

## 1. Changelog Display & Privacy Standard

Whenever updates are displayed in the public Changelog (`/changelog`):

1. **Default Visibility Limit:**
   - Only the **last five (5) updates** must be visible upon initial load.
   - This ensures the UI remains focused, clean, and immediately digestible for users without infinite scroll fatigue.

2. **Commit IDs Strictly Hidden:**
   - Git commit hashes / IDs must **NEVER** be displayed in public changelog views or reference badges.
   - Public reference chips should only display domain references (e.g. `Build Ref`, `Repair Ref`, or semantic version tags). `commitHash` fields must be omitted or sanitized to `null` in public serialization.

3. **Universal Version History Access:**
   - Users who wish to inspect historical versions must always be provided an accessible, interactive toggle/control (e.g. `View all version history (X releases)` / `Show latest 5 updates only`).
   - The archive view organizes all releases chronologically by version, detailing all recorded changes and affected sections.

---

## 2. Project-Wide Consistency & Truthfulness Protocol

Whenever a change or architectural evolution is made anywhere in the codebase (e.g. SDS standard, sandbox pool, skill counts, schema, APIs):

1. **Full-Repo Impact Sweep:**
   - Do **NOT** leave outdated statements, past claims, or conflicting numbers in any part of the project.
   - Example: If registry skills expand to 53 canonical skills, update all references (`README.md`, `SKILLOS_STATE.md`, `docs/`, `MASTER_IMPLEMENTATION_GUIDE.md`). Never allow "50 skills" to linger alongside "53 skills".
   - If an SDS specification evolves (e.g. SDS 1.0 JSON specification in `sds/spec/1.0/sds-1.0.json`), ensure code generators (`npm run sds:generate`), type definitions, runtime evaluators, and test fixtures match completely.

2. **Zero Code Debt & Zero False Claims:**
   - Do not claim a feature is verified unless supported by passing automated tests or current runtime evidence.
   - Eliminate obsolete migration workarounds, orphaned endpoints, or deprecated flags as soon as their replacement is verified.

---

## 3. Mandatory Changelog Record on Significant Updates

For every architectural upgrade, security remediation, or standard advancement:

1. **Update `CHANGELOG.md`:**
   - Record the version, date, title, root cause/motivation, and concrete implementation fixes.
   - Explicitly list the affected sections/modules.
2. **Database Seed & API Alignment:**
   - Ensure `platform/scripts/seed-changelog.ts` or database seeds reflect the newest milestone so production database records match repo truth.
