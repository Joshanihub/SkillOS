# SkillOS — Permanent Project-Wide Truth, Specification & Change Synchronization Protocol

**Status:** Permanent Project Rule  
**Scope:** Entire SkillOS Project (Platform, Runtime, Registry, CLI, MCP Gateway, APIs, Documentation, UX)  
**Applies to:** All future development, maintenance, documentation, product, UX, infrastructure, APIs, MCP, skills, specifications, configuration, testing, releases, and user-facing claims.  
**Priority:** Foundational Engineering and Product Law  

---

## 1. PURPOSE

SkillOS operates as a **synchronized system**, not as a collection of independently updated files.

Any change made to SkillOS can affect multiple parts of the project, including areas that may not be obvious from the file being edited.

Therefore:

> **Every change must be evaluated for its full project-wide impact, and every affected implementation, specification, interface, documentation page, UI surface, test, configuration, metadata record, generated artifact, and user-facing claim must be synchronized with the new truth.**

The objective is to eliminate:
- Stale specifications and outdated documentation
- Contradictory counts (e.g. tool counts, skill counts)
- False capability or production-readiness claims
- Obsolete implementations and dead/hanging features
- Database and infrastructure drift (e.g. Neon vs Supabase confusion)
- Unsynchronized AI provider configurations or model names
- Fragmented support contact information

---

## 2. THE CORE INVARIANT

> **One current truth. Complete propagation. Historical accuracy. Evidence before claims.**

The project maintains:

**Current Specification = Current Implementation = Current Interfaces = Current Documentation = Current UI = Current Tests = Current Configuration = Current Metadata = Current Production Behavior**

Historical records are exempt from matching current truth only when they intentionally describe a previous state (e.g. historical changelog releases).

---

## 3. CANONICAL SOURCE OF TRUTH

SkillOS maintains [`docs/SKILLOS_CANONICAL_SPECIFICATION.md`](./SKILLOS_CANONICAL_SPECIFICATION.md) as the machine-readable and human-readable authoritative source of truth.

All counts, capabilities, models, tools, and architecture descriptions must be derived from or reconciled against this specification.

---

## 4. CHANGE PROPAGATION SEQUENCE (11-STEP PROTOCOL)

Whenever any change is proposed or implemented, execute this sequence:

1. **Understand & Identify:** Determine exactly what changed (schema, route, skill, tool, provider, config, UI).
2. **Locate Authority:** Identify the canonical specification governing the change.
3. **Calculate Impact:** Map direct dependencies, indirect dependencies, and user-facing surfaces.
4. **"And Everything Else" Discovery:** Independently discover dependencies not manually listed by the developer.
5. **Implement with Verification:** Make code changes following zero-mock, fail-closed principles.
6. **Synchronize Documentation & UI:** Update every affected guide, README, UI label, and help text.
7. **Synchronize Tests & Baselines:** Update tests to reflect new truth; never edit tests just to pass.
8. **Audit Security & Secrets:** Verify zero credential exposure and least-privilege tool execution.
9. **Final Contradiction Scan:** Run project-wide searches for previous numbers, names, or claims.
10. **Record in Changelog:** Add a verified, impact-mapped changelog entry (latest 5 default, hidden commit hashes, full history accessible).
11. **Evidence Verification:** Produce an evidence matrix proving the change is operational.

---

## 5. SEVERITY CLASSIFICATION

- **P0 — Critical:** Security vulnerability, credential exposure, database reset hazard, production outage, or major false capability claim.
- **P1 — High:** Broken user flow, major architecture drift, incompatible API/MCP schema, incorrect public tool or skill count.
- **P2 — Medium:** Documentation drift, incomplete integration, stale UI labels, configuration inconsistency.
- **P3 — Low:** Minor terminology inconsistency, non-critical metadata drift, cosmetic formatting.

---

## 6. PERMANENT DEFINITION OF "DONE"

For SkillOS:

> **Done means synchronized, verified, documented, operational where applicable, historically accurate, and free of known contradictory current-state claims.**
