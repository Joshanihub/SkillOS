# SkillOS UI/UX Redesign Rules, System Guidelines & Master TODO

Last Updated: November 2, 2026
Status: ACTIVE SPECIFICATION & BACKLOG
Applies to: All marketing, platform, dashboard, studio, and settings interfaces.

---

## 1. Core Architecture & Theme Rules

### 1.1 Architectural Blueprint & Stitch Aesthetic
- **Drafting Coordinate System**: Every primary view should carry delicate structural grid markings, crosshair reticles, hairline measurement dividers, and coordinate labels (e.g. `T_TRACE // DETERMINISTIC`, `REL 0.88`, `SYS_ORT_GRT`).
- **Mathematical & Astrolabe Illustrations**: Use SVG wireframe line art (celestial rings, isometric cubes, polar coordinate reticles) instead of heavy skeuomorphic cards, 3D Canvas blobs, or generic illustrations.
- **Palette & Tokens Only**:
  - Backgrounds: `var(--bg-base)`, `var(--bg-surface)`, `var(--bg-elevated)`.
  - Borders: `var(--border-subtle)`, `var(--border-default)`, `var(--border-strong)`.
  - Accents: `var(--accent)` (SkillOS rust/orange `#e8601f`), `var(--accent-muted)`, `var(--accent-border)`.
  - Text: `var(--text-primary)`, `var(--text-secondary)`, `var(--text-tertiary)`.
  - **Zero hardcoded hex values** in component styles. All theming must adapt seamlessly between dark and light themes.

### 1.2 Layout & Component Anti-Patterns
- **No Clashing Skewed Cards**: Do NOT add rounded white container cards with 3D canvases that break the architectural blueprint framing.
- **Single Source of Truth for Controls**: If a section (like the Hero) provides assistant docks, the global floating triggers must be suppressed or synchronized cleanly via `AssistantSignalContext` to prevent visual duplication.
- **Clarity Over Obscurity**: Interactive triggers must have solid borders, distinguishable icons, and explicit names (`SkillOS Assistant`, `Ask Guide`). Do not wash them out into unreadable transparent text.

### 1.3 Accessibility & Production Standards (WCAG 2.1 AA)
- Minimum 44px touch targets on interactive controls (`.heroBtnPrimary`, `.dockCardButton`).
- Explicit focus rings: `:focus-visible { outline: 2px solid var(--accent); outline-offset: 3px; }`.
- Screen-reader text and ARIA semantics on all toolbars, dialogs, and non-text indicators (`role="toolbar"`, `aria-label`).
- Full support for `prefers-reduced-motion: reduce` (strip infinite animations) and `forced-colors: active` (Windows High Contrast).

---

## 2. Redesign Implementation Master Backlog (TODO)

| Phase / Section | Target View / Route | Current State | Required Redesign & Implementation | Status |
|---|---|---|---|---|
| **01. Hero Section** | `/` (Homepage Top) | Stitch drafting editorial layout, astrolabe + isometric math SVGs, high-contrast dock cards for SkillOS Assistant + Ask Guide | Completed & verified; no card overlay, crisp assistant dock opening modals on right | ✅ DONE |
| **02. Live Stats & Marquee** | `/` (`#stats-overview`) | Blueprint coordinate bar & tier-tagged marquee (`blueprintStatsBar`, `blueprintMarqueeContainer`) | Completed & verified | ✅ DONE |
| **03. Problem & SDS Overview** | `/` (`#problem-sds-blueprint`) | Before/After architectural specification blueprint (`BEFORE // AD_HOC_PROMPTS` vs `AFTER // SKILLOS_SDS_V1.1`) + `SDS-01..06` spec nodes | Completed & verified | ✅ DONE |
| **04. Tier Architecture Map** | `/` (`#tier-architecture`) | CSS-token blueprint matrix (`TIER_00..TIER_04`) with SVG dependency trace | Completed & verified | ✅ DONE |
| **05. Featured Skills Grid** | `/` (`#featured-skills`) | Technical blueprint manifests (`manifestCard`) with version, tier, activations, and 13-component SDS metadata | Completed & verified | ✅ DONE |
| **06. MCP Quick Start Section** | `/` (`#mcp-quick-start`) | `McpQuickStartWiring` interactive client selector (Cursor/VS Code, Zed, Claude Desktop) with wiring diagram and copyable token slots | Completed & verified | ✅ DONE |
| **07. Marketplace Catalog** | `/marketplace` | Blueprint grid hero, aligned filter surface, and token-based catalog cards (`Marketplace.module.css`) | Completed & verified | ✅ DONE |
| **08. Answer Studio** | `/answers` | Drafting canvas with calibration tags (`[EXCERPT_RETRIEVED]`, `[INCONCLUSIVE]`, `[VERIFY_REQUIRED]`) (`AnswerStudio.tsx`) | Completed & verified | ✅ DONE |
| **09. Registry Explorer** | `/skills/[slug]` | Architectural spec header (`REGISTRY_SPEC // TIER_0x`) and CSS-token tier badges (`skills/[skillName]/page.tsx`) | Completed & verified | ✅ DONE |
| **10. User Dashboard** | `/dashboard` | Mission-control blueprint header divider and global blueprint grid surface (`Dashboard.module.css`, `globals.css`) | Completed & verified | ✅ DONE |

---

## 3. How to Execute Each Redesign Task

1. **Activate Modes**: Declare `SYSTEMS`, `MAKER`, `OPERATOR`, `ADVERSARY`, or `EMPIRICIST` before altering interfaces.
2. **Read Existing Functionality**: Never remove or break existing client actions, routing, or event dispatchers.
3. **Use the Blueprint CSS Tokens**: Leverage grid line patterns, corner coordinate markers (`.draftCornerMarker`), and monospace annotations.
4. **Run Verification Suite**:
   ```bash
   npx tsc --noEmit
   npm run test:truthfulness
   npx tsx scripts/reports/skill-detector-report.ts
   ```
