# Truth Kit: Universal Guardrails for AI & Human Teams

Truth Kit prevents claims drift, cross-environment data corruption, and accidental file deletions across any codebase.

## What It Protects
- **Facts Registry (`facts.json`)**: Declares single source of truth for counts and models; halts CI on discrepancies.
- **Guarded Claims (`claims-check.mjs`)**: Prevents unverified compliance/security claims (`SOC 2`, `certified`, `0%`) without ledger citations.
- **Target Guard (`target.mjs`)**: Refuses database commands when connection host does not match target environment (`prod`, `temp`, `local`). Requires dual-confirmation for production writes.
- **Cleanup Guard (`cleanup-guard.mjs`)**: Blocks deletion of recent files (<60d), referenced code, or planning documents (`TODO`, `PLAN`, `ROADMAP`, `REDESIGN`).
- **Agent Truth Protocol (`AGENTS.md`)**: Enforces `Unsaved output = Not run` for coding agents (Claude, Gemini, Antigravity, Cursor).

## Quick Start
```bash
# 1. Initialize Truth Kit in your repository
node path/to/truth-kit/init-truth-kit.mjs

# 2. Verify facts and declared equalities
node scripts/facts-check.mjs

# 3. Scan marketing copy and docs for claims
node scripts/claims-check.mjs

# 4. Guard database scripts
node scripts/migrate.mjs --target=temp
```

## Structure Installed
```text
├── docs/
│   ├── environments.json     # Environment host prefixes
│   ├── facts.json            # Verified system facts & equalities
│   └── guarded-claims.json   # Regulated compliance terms
├── scripts/
│   ├── lib/target.mjs        # Database environment barrier
│   ├── facts-check.mjs       # Facts registry runner
│   ├── claims-check.mjs      # Surface claims scanner
│   └── cleanup-guard.mjs     # File deletion barrier
├── .github/workflows/truth.yml # Free CI drift detection
└── AGENTS.md                 # Agent behavior contract
```
