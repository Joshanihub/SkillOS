# SkillOS System Facts Report

**Generated:** 2026-12-14T20:28:03.648Z  
**Commit:** `4d329cb`  
**Status:** ✅ ALL EQUALITIES PASSED  

## 1. Measured Facts Inventory

| Fact ID | Description | Expected | Measured | Status | Source |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `skills.repoActive` | Active skill specification markdown files in registry/tier-* | `54` | `54` | **PASS** | `repo` |
| `skills.dbTotal` | Total Skill rows in database | `54` | `(skipped: pass --target=temp|prod)` | **SKIPPED** | `database` |
| `skills.visible` | Active skills served by bundle manifests and registry reader | `54` | `54` | **PASS** | `repo` |
| `skills.cardsOnPage` | Number of unique skill card links rendered on /skills page | `54` | `54` | **PASS** | `http` |
| `skills.homepageText` | Skill count displayed on public homepage hero copy | `54` | `54` | **PASS** | `http` |
| `mcp.toolsInventory` | Tools declared in MCP conformance inventory specification | `53` | `53` | **PASS** | `repo` |
| `mcp.toolsLive` | Tools reported by live MCP conformance matrix endpoint | `53` | `53` | **PASS** | `http` |
| `routes.count` | Number of Next.js API/app route handler files | `190` | `190` | **PASS** | `repo` |
| `pages.count` | Number of Next.js page component files | `71` | `71` | **PASS** | `repo` |
| `prisma.models` | Number of data models declared in Prisma schema | `87` | `87` | **PASS** | `repo` |
| `prisma.migrations` | Number of applied Prisma migrations in schema repository | `36` | `36` | **PASS** | `repo` |
| `cli.version` | Version string of SkillOS developer CLI package | `1.4.3` | `1.4.3` | **PASS** | `repo` |
| `prod.version` | Git commit SHA deployed on live production health endpoint | `0f87bf4` | `0f87bf4` | **PASS** | `http` |

## 2. Declared Equalities

- **skills.consistency** (`skills.visible == skills.cardsOnPage == skills.homepageText`): ✅ **PASS**
- **mcp.inventoryParity** (`mcp.toolsInventory == mcp.toolsLive`): ✅ **PASS**
- **deployment.sync** (`prod.version == main HEAD`): ✅ **PASS**

---
_Report generated autonomously by `scripts/facts-check.mjs` (Truth Guard G1)._