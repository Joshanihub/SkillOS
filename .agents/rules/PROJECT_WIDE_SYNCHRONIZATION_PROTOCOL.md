# SkillOS — Permanent Project-Wide Truth, Specification & Change Synchronization Protocol

**Status:** Permanent Project Rule  
**Scope:** Entire SkillOS Project (Platform, Runtime, Registry, CLI, MCP Gateway, APIs, Documentation, UX)  
**Applies to:** All future development, maintenance, documentation, product, UX, infrastructure, APIs, MCP, skills, specifications, configuration, testing, releases, and user-facing claims.  
**Priority:** Foundational Engineering and Product Law  

---

## 1. PURPOSE & CORE RULE

> **One current truth. Complete propagation. Historical accuracy. Evidence before claims.**

SkillOS operates as a synchronized system. Any change must be evaluated for its full project-wide impact, and every affected implementation, specification, interface, documentation page, UI surface, test, configuration, metadata record, generated artifact, and user-facing claim must be synchronized with the new truth.

---

## 2. CANONICAL SPECIFICATION

Authoritative source of truth: [`docs/SKILLOS_CANONICAL_SPECIFICATION.md`](../../docs/SKILLOS_CANONICAL_SPECIFICATION.md).
- Total Skills: 53 canonical skills (Tier 0–4)
- SDS Version: 1.0
- MCP Tools: 45 registered tools across 8 domains
- Database: Neon Serverless PostgreSQL (never Supabase for platform DB)
- AI Model Layer: Provider-agnostic with resilient fallback; Google Gemini server-side via `SKILLOSUSERGUIDE_API_KEY`
- Support Channels: WhatsApp (`+254180952161`), Email (`support@founderskillos.xyz`), Instagram (`@skilloslabsinc`), Reddit (`u/skillOsv`)

---

## 3. CHANGE COMPLETION RULE

A change is not "done" merely because code compiles or tests pass.
A change is complete only when all applicable layers are synchronized:
**Specification → Architecture → Implementation → Database → APIs → MCP → Skills → Configuration → Security → UI → Documentation → Tests → Runtime → Production → Changelog → AI Assistant Knowledge.**
