# SkillOS Labs Inc Project Rules Specification (v1.0.0)

Project Rules enable you to define a "project constitution" that every activated SkillOS Labs Inc agent must follow within your project workspace. This ensures code consistency, architectural integrity, and regulatory compliance without needing to repeat rules in every prompt.

Rules are declared in a file named `SkillOS Labs Inc.rules.yaml` or `.SkillOS Labs Incrules` at the root of your workspace.

---

## 1. Schema Definition

```yaml
version: "1.0.0"
project:
  name: "My SaaS Platform"
  environment: "Next.js 16 (App Router) + TypeScript"
  primary_language: "TypeScript"

coding_standards:
  indentation: "2 spaces"
  strict_types: true
  naming_conventions:
    files: "camelCase or kebab-case"
    components: "PascalCase"
    constants: "UPPER_SNAKE_CASE"
  lint_preference: "ESLint + Prettier"

architecture:
  pattern: "Modular Monolith"
  directory_structure: |
    - /src/app      # Next.js pages
    - /src/components # Shared UI
    - /src/lib      # Core functions
    - /src/styles   # Global CSS
  state_management: "Zustand (client-side) + React Query (server-state)"
  api_layer: "Next.js Server Actions & Route Handlers"

compliance:
  regime: "GDPR"
  data_residency: "EU-West-1 (Dublin)"
  pii_handling: |
    - Never log raw email, phone numbers, or billing info.
    - Encrypt sensitive data at rest using AES-256-GCM.

restrictions:
  forbidden_libraries:
    - "lodash" # Use native array methods
    - "moment" # Use date-fns or native Date
  forbidden_patterns:
    - "inline style tags (use globals.css or CSS modules)"
    - "raw SQL queries (must use Prisma client)"
```

---

## 2. Dynamic Runtime Injection

When the SkillOS Labs Inc MCP Runtime activates a skill, it scans parent folders for a `SkillOS Labs Inc.rules.yaml` file. If found:
1. The rules are parsed.
2. A Markdown block `## 14. Project Rules & Constraints` is appended dynamically to the activated system prompt.
3. The LLM is instructed to treat these rules as high-priority constraints overriding standard domain defaults.

---

## 3. Compliance Level

| Rule Group | Level | Enforcement Mechanism |
|---|---|---|
| Coding Standards | HIGH | Blocked during continuous validation if violated |
| Architecture | CRITICAL | Checked by Software Architect quality gates |
| Compliance | CRITICAL | Enforced via Safety Layer (Component 11) |
| Restrictions | HIGH | Lint checks / static analysis hooks |
