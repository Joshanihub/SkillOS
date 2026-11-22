# SkillOS Labs Inc

### A structured skill registry, runtime, and web platform.

[![SkillOS MCP server](https://mcprush.com/badge/skillos-mcp/card.svg)](https://mcprush.com/to/skillos-mcp?ref=badge)

---

SkillOS Labs Inc is a project to structure, validate, and execute AI skills across compatible tools.

Not a prompt library. Not a chatbot wrapper. Not another agent framework.

A **project** for designing, validating, versioning, and orchestrating specialized
AI skills. Repository contents and configuration do not by themselves establish
that every feature is available or production-ready.

---

## Problem Hypothesis

Skill instructions are often written in inconsistent formats, and their behavior can
vary across models, users, and sessions. Teams may also lack a shared way to review,
version, route, and measure reusable domain instructions. SkillOS is being built to
address those problems; the repository does not establish how often they occur or
how much the platform improves them for users.

---

## The Aim

SkillOS aims to make reusable AI skills easier to structure, review, and use across
compatible tools. This is a product direction, not a claim that the project is an
industry-wide standard.

The real asset is not the skills themselves.
The real asset is the compiler behind them — a standard so rigorous
that generating skill #100 costs the same effort as generating skill #1.

---

## Founding Principle

The project aims to support contributions across regions, languages, and
technical contexts. Review the license file for the component you use. The
platform license parameters are currently marked as pending legal approval.

---

## What's Inside

```
SkillOS Labs Inc/
│
├── SKILL-DEFINITION-STANDARD.md   ← The SDS — the governance contract
├── SKILL-CREATOR.md               ← The compiler — generates SDS-compliant skills <!-- claim:test-mcp -->
├── CONTRIBUTING.md                ← How to contribute a skill
├── context.md                     ← Feed this to your AI coding tool each session
│
├── registry/
│   ├── tier-0/                    ← Foundational disciplines
│   │   └── software-architect-v1.0.1.md   ← v1.0.1: observability fix
│   ├── tier-1/                    ← Domain specialists
│   │   └── frontend-specialist-v1.0.0.md
│   ├── tier-2/                    ← Technology experts
│   │   └── react-expert-v1.0.0.md
│   ├── tier-3/                    ← Pattern specialists
│   └── tier-4/                    ← Orchestration
│
├── platform/                      ← v6.0 Web Platform (Next.js 16)
│   ├── src/app/                   ← Page routes
│   ├── src/components/            ← Shared components
│   ├── src/lib/                   ← Server-side logic, skills reader
│   └── src/styles/globals.css     ← Design system tokens and primitives
│
└── validation/
    └── test-harness.md            ← Standardized tests every skill must pass
```

---

## What SkillOS Labs Inc Is

SkillOS Labs Inc is the missing execution layer between humans, AI models, tools, workflows,
and autonomous agents. It standardizes how AI systems interact with human knowledge
the same way operating systems standardized how software interacts with hardware.

**Knowledge tells AI what exists.**
**Skills teach AI how to execute.**
**Agents determine who performs the work.**
**Models provide the intelligence.**
**SkillOS Labs Inc orchestrates everything.**

---

## Architecture Design Model

The layers below describe the intended architecture. They are not a deployment
diagram or evidence that each layer is complete in production.

SkillOS Labs Inc is built as eight connected layers. Each layer is independently useful
and progressively enables more powerful AI-assisted work.

```
┌─────────────────────────────────────────────────────────┐
│  JUDGMENT LAYER    Business context · Risk · Approvals  │
├─────────────────────────────────────────────────────────┤
│  MEMORY LAYER      Project knowledge · Agent context    │
├─────────────────────────────────────────────────────────┤
│  AGENT LAYER       Multi-agent coordination             │
├─────────────────────────────────────────────────────────┤
│  WORKFLOW LAYER    Skills chained into full pipelines   │
├─────────────────────────────────────────────────────────┤
│  SKILL LAYER  ←    SDS · Skill Creator · Registry       │
│  LIVE NOW          The foundation everything builds on  │
├─────────────────────────────────────────────────────────┤
│  TOOL LAYER        MCP servers · APIs · IDEs · Cloud    │
├─────────────────────────────────────────────────────────┤
│  VALIDATION LAYER  Continuous quality evaluation        │
├─────────────────────────────────────────────────────────┤
│  MODEL LAYER       Model-agnostic execution marketplace │
└─────────────────────────────────────────────────────────┘
```

**Build once. Execute anywhere. Improve continuously.**
**Own the workflow — not the model.**

---

## Platform Components

**Skill Layer** — What's live now. Reusable AI skills containing instructions,
workflows, reasoning patterns, validation criteria, templates, and execution metadata.
Any domain: software architecture, UI design, medical documentation, financial analysis,
legal review, marketing, research, data engineering, cybersecurity, and more.

**Workflow Layer** — Skills chained into complete production pipelines.
Research → Plan → Design → Build → Test → Deploy → Monitor.
Rather than isolated prompts, SkillOS Labs Inc executes complete workflows.

**Agent Layer** — Multiple AI agents collaborating using skills.
Architect, Engineer, Designer, Researcher, Reviewer, Tester, Security Auditor,
Product Manager, Technical Writer — each specializing while SkillOS Labs Inc coordinates.

**Model Layer** — Completely model-agnostic. Generate with Claude. Review with GPT.
Optimize with Gemini. Verify with open-source. Skills outlive models.

**Tool Layer** — Skills invoke external capabilities through MCP servers, APIs,
databases, IDEs, browsers, cloud providers, GitHub, Figma, Notion, Slack,
Google Workspace, Microsoft 365, and enterprise systems.

**Validation Layer** — Execution quality continuously evaluated: correctness,
completeness, security, performance, consistency, compliance, user satisfaction.
Skills improve through measurable feedback rather than prompt tweaking.

**Memory Layer** — Projects maintain persistent knowledge. Skills maintain execution
methodology. Agents maintain working context. Enables long-running autonomous work
with human oversight.

**Judgment Layer** — The distinction between "technically correct" and "production ready."
Incorporates business context, user intent, domain expertise, risk analysis, ethics,
scalability, and operational constraints. AI produces possibilities — Judgment
determines what should actually be shipped.

**Project Rules** — A project's constitution. Every project has configurable standards
every skill and agent must follow: coding standards, architecture principles, naming
conventions, testing requirements, security policies, design systems, compliance rules.
Auto-generated from project type with full manual override.

**Agent as a Service (AaaS)** — Organizations assemble AI workforces using skills.
Agent teams plan, research, design, develop, review, deploy, operate, monitor, and improve.
Humans handle strategy, approvals, and high-impact decisions.

---

## Quick Start

**Connect via MCP (Model Context Protocol):**

SkillOS exposes 45+ tools through MCP, allowing AI clients like Cursor, Claude Desktop, VS Code, and Windsurf to access skills programmatically.

⚠️ **Common issue:** Getting HTTP 403 Forbidden? See the [**MCP Setup Guide (MCP-SETUP.md)**](MCP-SETUP.md) for authentication configuration and troubleshooting.

**Use an existing skill:**

1. Browse the `registry/` folder
2. Copy the skill's system prompt into any compatible AI interface
3. Start working — no setup, no account, no vendor lock-in

**Generate a new skill:**

1. Open `SKILL-CREATOR.md`
2. Copy the system prompt into any capable AI interface
3. Type: `COMPILE SKILL: [your domain]`
4. The compiler runs 10 phases and outputs a complete, SDS-compliant skill <!-- claim:test-mcp -->

**Contribute a skill:**

1. Read `CONTRIBUTING.md`
2. Use the Skill Creator to generate your skill
3. Run all three validation tests from `validation/test-harness.md`
4. Submit a PR with your skill and its completed Validation Record
---

## The Skill Definition Standard (SDS)

Every skill in this registry conforms to 13 required components.
A skill missing any component fails validation and is not published.

| #   | Component                | Purpose                                                                  |
| --- | ------------------------ | ------------------------------------------------------------------------ |
| 1   | Skill Metadata           | Machine-readable header for registry indexing and dependency resolution  |
| 2   | Professional Identity    | Realistic, credible expertise profile with confidence calibration        |
| 3   | Knowledge Taxonomy       | Hierarchical domain knowledge map with evolution state per concept       |
| 4   | Capability Boundaries    | Explicit in-scope and out-of-scope with clean routing table              |
| 5   | Decision Engine          | Branching logic — not prose. Ambiguity protocol and mode selection       |
| 6   | Constraint Matrix        | 13 cross-cutting concerns mapped to domain-specific weights              |
| 7   | Failure Mode Library     | 15+ real, domain-specific failure modes — not generic engineering advice |
| 8   | Quality Gate Checklist   | Self-review the skill runs on its own output before delivering           |
| 9   | Output Template Library  | Code, review, debug, teach — auto-selected based on request type         |
| 10  | Ethical Constraint Layer | Runs before output generation, not after. Domain-specific rules required |
| 11  | Safety Layer             | Blast radius, reversibility, data minimalism, downstream impact          |
| 12  | Collaboration Contract   | Typed I/O interface for multi-skill orchestration                        |
| 13  | Validation Record        | Three test results required before a skill can be published              |

---

## Skill Tier System

Skills are organized in a dependency hierarchy that enables orchestration.

| Tier   | Purpose                                                  | Examples                                                                 |
| ------ | -------------------------------------------------------- | ------------------------------------------------------------------------ |
| Tier 0 | Foundational disciplines — all skills inherit from these | Software Architecture, Systems Thinking, Security, Performance           |
| Tier 1 | Domain specialists                                       | Frontend, Backend, DevOps, ML/AI, Database, Cloud, Mobile                |
| Tier 2 | Technology experts                                       | React, Next.js, TypeScript, Node.js, PostgreSQL, Docker                  |
| Tier 3 | Pattern specialists                                      | Auth, Caching, CI/CD, Observability, Testing, Real-time                  |
| Tier 4 | Orchestration                                            | Context routing, task planning, specialist activation, memory management |

---

## How Skills Collaborate

Skills are not isolated. They pass typed context to each other.

```
Example: Building a new SaaS product

Software Architect (Tier 0)
  → Outputs: architecture decision, module boundaries,
    data ownership map, API contract shapes

Frontend Specialist (Tier 1) receives architect output
  → Outputs: component hierarchy, state architecture,
    rendering strategy, API requirements

React Expert (Tier 2) receives frontend specialist output
  → Outputs: production component code, hook patterns,
    performance optimization, test cases

Each specialist works within its domain.
Each handoff is a typed contract, not a vague summary.
```

---

## Web Platform

The SkillOS Labs Inc web platform (`platform/`) is a Next.js 16 application (platform v6.0).

### Platform Pages

| Route                    | Description                                                   |
| ------------------------ | ------------------------------------------------------------- |
| `/`                      | Marketing landing page                                        |
| `/marketplace`           | Browse and filter all skills in the registry                  |
| `/marketplace/templates` | Pre-built multi-agent workflow templates                      |
| `/skills/[skillName]`    | Individual skill detail with activation                       |
| `/studio`                | AI-assisted skill creation studio                             |
| `/connectors`            | Connector catalog and configuration UI; availability depends on adapters, credentials, and account access |
| `/pricing`               | Plan comparison and subscription management                   |
| `/dashboard`             | User dashboard with skill activation history                  |
| `/dashboard/workflows`   | Workflow builder and template runner                          |
| `/dashboard/connectors`  | Connector management per user                                 |
| `/admin`                 | Admin overview (role-gated)                                   |
| `/admin/skills`          | Skill management and feature flags                            |
| `/admin/review`          | PR review queue for contributions                             |
| `/admin/rate-limits`     | Rate limit policy editor per plan                             |

### Design DNA

The platform uses a strict **Design DNA** — a visual identity enforced through
CSS custom properties defined in `platform/src/styles/globals.css`.

| Token               | Value              | Usage                                  |
| ------------------- | ------------------ | -------------------------------------- |
| `--font-display`    | `Playfair Display` | All headings, hero titles              |
| `--font-body`       | `Instrument Sans`  | Body copy, UI text                     |
| `--font-mono`       | `JetBrains Mono`   | Code, technical labels                 |
| `--accent`          | `#E8601F`          | Saffron orange — primary action color  |
| `--bg-base` (light) | `#FAF7F2`          | Parchment — warm off-white background  |
| `--bg-base` (dark)  | `#0A0A08`          | Near-black — deep dark mode background |

### CSS Architecture Rules

Every engineer building on SkillOS Labs Inc must follow these rules to maintain design
integrity and prevent layout regressions:

1. **One CSS Module per page/feature** — never append new component styles to
   `globals.css`. Create `[ComponentName].module.css` for every new page.

2. **No hardcoded viewport units on wrappers** — never use `height: 100vh` or
   `min-height: 100svh` on section wrappers. Use `padding` and `block`-level
   flow instead. Viewport-height wrappers cause layout collapse.

3. **No inline `style={{}}` props for layout** — all layout, spacing, and
   typography belongs in CSS Modules. Inline styles are acceptable only for
   dynamic, data-driven values (e.g., a progress bar `width: ${pct}%`).

4. **Header offset** — the global nav is `64px` tall. Sections that appear
   below the header must use `padding-top: calc(var(--space-N) + var(--header-height, 64px))`
   not `paddingTop: 64`.

5. **Use design tokens, never raw values** — use `var(--space-4)`, `var(--accent)`,
   `var(--radius-lg)` etc. Never write `16px`, `#e8601f`, or `8px` directly.

---

## Design Goals

**Language flexibility.** Skills are intended to follow the user's language;
actual behavior depends on the skill instructions and model.

**Regional context.** Skills are intended to request relevant jurisdiction and
cultural context. Named frameworks below are examples, not a claim of compliance:
GDPR (EU) · NDPR (Nigeria) · Kenya Data Protection Act ·
PDPA (Singapore, Thailand) · LGPD (Brazil) · CCPA (California) ·
PIPEDA (Canada) · POPIA (South Africa) · HIPAA (US Healthcare) ·
SOC 2 · ISO 27001 · EU AI Act · and other frameworks where relevant. <!-- claim:test-mcp -->

**No default infrastructure.**
Not AWS. Not US-timezone deployment. Not high-bandwidth internet.
Not English-language variable names.

**No default team culture.**
Skills adapt communication style to the context provided.

**Model portability.** Skills aim to use model-neutral instructions, but each
model and tool integration requires its own compatibility checks.

**Safety and ethics are design goals.** Prompt instructions alone do not guarantee
that a model or runtime will prevent harm, data disclosure, or incorrect output.

**Safety is distinct from security.**
Security: auth, encryption, injection prevention.
Safety: data minimalism, reversibility, blast radius,
downstream impact on real people not in the conversation.

---

## Model and Tool Selection

Model names, pricing, benchmarks, context limits, and tool capabilities change quickly.
This repository does not publish a fixed provider or model recommendation. Choose
providers against the actual task, privacy requirements, latency, reliability,
licence, and budget; verify current details with the provider before use.

The platform's configured providers and enabled capabilities are deployment-specific.
An adapter or environment variable in the repository does not prove that its provider
is configured, available, or used in production.
## Ambiguity Resolution Protocol

Every skill in the registry uses this exact decision rule.
No skill blocks indefinitely waiting for perfect information.

```
Request completeness ≥ 80%  → Proceed. Document assumptions inline.
Request completeness 50–79% → Ask ONE focused clarifying question. Then proceed.
Request completeness < 50%  → Ask maximum THREE questions. Then proceed.
NEVER                       → Block indefinitely waiting for perfect information.
```

---

## Repository Scope

This repository contains code and documentation for the skill registry, CLI, runtime,
Next.js platform, MCP endpoint, workflow execution, billing, and governance surfaces.
Presence in the repository is not evidence that a feature is end-to-end complete,
configured in a particular deployment, or production-ready. See
docs/PROJECT_WIDE_ASSURANCE_AUDIT.md for the current verification status and known gaps.
## Platform Setup & Environment Configuration

To run the SkillOS Labs Inc web platform locally:

```bash
cd platform
cp .env.example .env.local
npm install
npm run dev
```

### Connector Credential Encryption

To enable encrypted storage for third-party connector credentials (AES-256-GCM), generate a 64-character hexadecimal key:

```bash
openssl rand -hex 32
```

Set the generated value in your environment:

```env
CONNECTOR_ENCRYPTION_KEY="<64-hex-character-key>"
```

> **Note:** An all-zeroes or unset key disables credential storage and surfaces a configuration warning in the Connector settings UI without exposing storage forms.

---

## Contributing

Read `CONTRIBUTING.md` before submitting.

**The quality bar:** Would a senior engineer in this domain look at this
skill and trust it to represent their field accurately? If not — revise.

**Contribution review criteria:**

- All 13 SDS components present and complete
- Validation Record showing all three tests passed
- Follow the license notice for the destination component; platform license parameters remain pending legal approval
- No default language, region, or infrastructure assumed
- Domain-specific failure modes (not generic engineering advice)
- Domain-specific ethical constraints (beyond the universal three)

**What gets rejected:** anything that skips the standard.

Submitting a contribution does not grant maintainer status; maintainers decide whether to accept and publish changes.

---

## Supporting the Project

For current project support or partnership options, contact the project maintainer.
No fundraising terms, donation processing, or use of funds are represented here.

**Contribute without code or money:**

- Run validation tests on existing skills and submit results
- Add regional regulatory guidance not yet covered
- Translate skills or README content into other languages
- Report skills that produce incorrect or outdated output
- Write tutorials, examples, or integration guides
- Update model or tool recommendations as the landscape shifts

**Compute contributions:**
If you have access to compute for multi-model validation testing,
open an issue with the label `compute-offer`.

---

## License Status

The root scope notice identifies Apache 2.0 for the standard, registry, runtime,
CLI, and DCS. The platform license parameters are marked as a draft pending legal
approval. Read the applicable component license file and obtain qualified legal
advice before relying on the platform terms.

---

## Acknowledgment

SkillOS Labs Inc was developed with human and AI assistance. Repository contents,
licenses, authorship, and current production status should be checked against their
respective source records rather than inferred from this summary.

---

_SkillOS Labs Inc · See component-specific license notices; platform license parameters are pending legal approval._
