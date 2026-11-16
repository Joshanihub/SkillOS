# Brief 8: Updates, Changelog & "NEW" System
## Phase 0 Audit & Phase 1 Design Specification (Amended)

**Branch:** `feat/updates-system`  
**Base:** `main` @ `0c6cfc3`  
**Evidence Artifacts:**
- Reproduction Evidence: `evidence/raw/reproduce-brief8-badges.txt` (SHA-256 `e7af0246ae9709456edf90115b57c2e759775fd7a96ebcebd2345c9b60f66e19`)
- Skill Git History: `evidence/raw/skill-git-dates.txt` (SHA-256 `5ef377c7d2e9824c58ac850fdcf413b1a30bde1da86a1fa57731c682153a956f`)
- Phase 0 DB Audit: `evidence/raw/updates-audit.txt` (SHA-256 `9e38088de865cbb00767193da615a4621e9c7708eb912f0136f63ae4f22ddf41`)
- Editorial Proposal: `docs/changelog-editorial-proposal.md`

---

## 1. Reproduction of the Anonymous Visitor Bug (Amendment 0)

### Measured Evidence on Local Production Build (`Next.js 16.4.3`)

Tested on a production build (`http://localhost:3000/skills`) using Playwright headless:

| User Scenario | Total Skill Cards | Cards with "NEW" Badge | Percentage | Artifact / Screenshot |
|---|---|---|---|---|
| **(a) Anonymous Visitor** (signed out, no cookies) | 54 | **54** | **100%** | `evidence/raw/reproduce-anonymous-skills.png` |
| **(b) Brand-New Account** (signed in, zero section views) | 54 | **54** | **100%** | `evidence/raw/reproduce-brand-new-account-skills.png` |
| **(c) Existing Account with Current Cursor** (`lastViewedAt = now`) | 54 | **0** | **0%** | `evidence/raw/reproduce-existing-account-with-cursor-skills.png` |

### The Exact Rule Producing "NEW" for Anonymous Visitors

In `platform/src/app/skills/page.tsx:28-31`:
```tsx
let lastViewedAt: Date | null = null;
if (session?.user?.id) {
  lastViewedAt = await getLastViewedAt(session.user.id, "skills", prisma);
}
```
1. For an anonymous visitor, `session` is `null`. `lastViewedAt` remains initialized to **`null`** (not `undefined`).
2. `lastViewedAt` is passed as a prop into `<SkillCard skill={skill} lastViewedAt={lastViewedAt} />`.
3. In `platform/src/components/SkillCard.tsx:32`:
```tsx
const showNewBadge = lastViewedAt !== undefined && isItemNew(lastViewedAt, skillCreatedAt);
```
4. `(lastViewedAt !== undefined)` evaluates: `null !== undefined` → **`true`**.
5. `isItemNew(lastViewedAt, skillCreatedAt)` in `platform/src/lib/new-badge.ts:70-76`:
```tsx
export function isItemNew(lastViewedAt: Date | null, itemCreatedAt: Date): boolean {
  if (!lastViewedAt) {
    return true; // Never viewed — everything is new
  }
  return itemCreatedAt > lastViewedAt;
}
```
6. Because `lastViewedAt` is `null`, `!lastViewedAt` evaluates to **`true`**.
7. Therefore, `showNewBadge = true && true = true` for every single card on `/skills`.
8. `<NewBadge isNew={true} />` renders an emerald pill badge displaying `"NEW"` on all 54 cards for every signed-out visitor forever.

---

## 2. Concept Separation & Business Rules (Amendments 1 & 10)

The system cleanly separates three distinct concepts:

### Business Rules

#### Rule 1: Catalog Item "NEW" Badges (Skills, Connectors, Workflows)
```
isCatalogItemNew(item, viewer) =
  (now - item.firstPublishedAt <= 14 days)
  AND
  (
    viewer is Anonymous
    OR
    item.firstPublishedAt > max(viewer.baselineAt, viewer.sectionLastViewedAt)
  )
```
- **Anonymous visitors:** Only see items created within the last 14 days as NEW. Legacy skills (> 14 days old) never show NEW.
- **Brand-new accounts:** `baselineAt` is set to their signup time (`createdAt`). Items that existed before signup are **never** NEW.
- **Returning accounts:** Items published after their last visit to that section, within the 14-day recency window.

#### Rule 2: Changelog "Since Last Visit" (No 14-Day Limit)
Per Amendment 1, the 14-day window **must not** apply to release notes:
```
isChangelogEntryUnseen(entry, viewer) =
  entry.status == 'PUBLISHED'
  AND
  matchesAudience(entry.audience, viewer.role)
  AND
  entry.firstPublishedAt > max(viewer.baselineAt, viewer.changelogLastViewedAt)
  AND
  (now - entry.firstPublishedAt <= 90 days)  // 90-day retention ceiling
```
- A user returning after two months will see the updates they missed.
- The "What's New" panel displays up to 3 unseen entries (newest first) with an *"N more updates"* trigger linking to `/changelog`.
- Capped at a 90-day lookback ceiling to avoid overwhelming multi-year dormant accounts.

#### Rule 3: Version Update Badges (Deferred)
Explicitly deferred per Amendment 10. Catalog items only indicate additions (`NEW`), not patch/minor version updates.

---

## 3. Cursor Semantics & Client-Side Tracking (Amendment 2)

### Defect in Current System
Currently, cursors were either updated on initial server GET (marking items seen before the user scrolled or viewed them) or left un-updated until an explicit "Mark as read" button was pressed.

### New Protocol: Viewport Confirmation POST
1. **Never on GET or Prefetch:** Neither `next/link` prefetching nor initial server-side rendering updates the cursor.
2. **Client Post-Render Observer:** When the user lands on `/skills`, `/connectors`, or `/changelog`, the client component observes the rendered items.
3. **Exact Cursor Value:**
   ```
   newCursor = max(item.firstPublishedAt for all items actually rendered in the viewport)
   ```
4. **POST Endpoint:** The client fires `POST /api/user/section-views` with payload `{ section, lastViewedAt: newCursor.toISOString() }`.
5. **Debounce & Idempotency:** Debounced by 1,000 ms to avoid connection churn during rapid navigation.

---

## 4. Single Source of Truth & Consolidation (Amendments 3 & 4)

### Elimination of Redundant & Orphaned Systems

```
┌────────────────────────────────────────────────────────────────────────┐
│ BEFORE (Fragmented & Conflicting):                                     │
│  - UpdateEvent table (uncoordinated event creation)                    │
│  - UserUpdateState table (per-user/per-item row explosion)             │
│  - localStorage['skillos-changelog-seen'] (lost on consent reset)       │
│  - /api/sections/updates (orphaned route)                              │
│  - /api/user/new-content (double-counted items and events)             │
└────────────────────────────────────────────────────────────────────────┘
                                    │
                                    ▼ Consolidated Architecture
┌────────────────────────────────────────────────────────────────────────┐
│ AFTER (Single Source of Truth):                                        │
│  1. Content Tables: Skill, Connector, WorkflowTemplate                 │
│     - Key field: firstPublishedAt (DateTime, indexed)                  │
│  2. Release Notes Table: ChangelogEntry                                │
│     - Key fields: firstPublishedAt, status, userTitle, audience        │
│  3. Cursor State: UserSectionView                                      │
│     - Per-user cursor: userId + section -> lastViewedAt                │
│     - Unified sections: 'skills', 'connectors', 'workflows',           │
│                         'changelog', 'changelog-banner'                │
│  4. Server-Side Banner Dismissal:                                      │
│     - Stored as section = 'changelog-banner' in UserSectionView        │
│     - Persists across devices and survives cookie consent toggling     │
│  5. Deprecate & Retire:                                                │
│     - Retire /api/sections/updates (remove orphaned route)             │
│     - Bypass UserUpdateState per-item table                            │
│     - Stop duplicating ChangelogEntry rows into UpdateEvent            │
└────────────────────────────────────────────────────────────────────────┘
```

---

## 5. Additive Database Schema & Backfill Plan (Amendments 5 & 6)

### Schema Diffs (`schema.prisma`) — Purely Additive & Nullable

```prisma
// 1. Skill model extension
model Skill {
  // ... existing fields ...
  firstPublishedAt  DateTime?  @map("first_published_at") // null if draft/hidden; set on first public publish
  
  @@index([firstPublishedAt])
}

// 2. User model extension
model User {
  // ... existing fields ...
  baselineAt        DateTime?  @map("baseline_at")        // user account creation baseline (signup time)
}

// 3. ChangelogEntry model extension
model ChangelogEntry {
  // ... existing fields ...
  firstPublishedAt  DateTime?  @map("first_published_at") // immutable release timestamp
  status            String     @default("DRAFT")          // "DRAFT" | "PUBLISHED" | "ARCHIVED"
  userTitle         String?    @map("user_title")         // customer-facing plain-language title
  userSummary       String?    @map("user_summary")       // customer-facing plain-language summary
  audience          String     @default("ALL")            // "ALL" | "USER" | "OPERATOR"
  importance        String     @default("NORMAL")         // "NORMAL" | "CRITICAL"
  slug              String?
  
  @@index([firstPublishedAt, status, audience])
}
```

### Backfill & Migration Script (`scripts/migrate-updates-v2.sql`)

```sql
-- Migration: Additive columns for Updates V2
ALTER TABLE "Skill" ADD COLUMN IF NOT EXISTS "first_published_at" TIMESTAMP(3);
CREATE INDEX IF NOT EXISTS "Skill_first_published_at_idx" ON "Skill"("first_published_at");

ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "baseline_at" TIMESTAMP(3);

ALTER TABLE "ChangelogEntry" ADD COLUMN IF NOT EXISTS "first_published_at" TIMESTAMP(3);
ALTER TABLE "ChangelogEntry" ADD COLUMN IF NOT EXISTS "status" TEXT NOT NULL DEFAULT 'DRAFT';
ALTER TABLE "ChangelogEntry" ADD COLUMN IF NOT EXISTS "user_title" TEXT;
ALTER TABLE "ChangelogEntry" ADD COLUMN IF NOT EXISTS "user_summary" TEXT;
ALTER TABLE "ChangelogEntry" ADD COLUMN IF NOT EXISTS "audience" TEXT NOT NULL DEFAULT 'ALL';
ALTER TABLE "ChangelogEntry" ADD COLUMN IF NOT EXISTS "importance" TEXT NOT NULL DEFAULT 'NORMAL';
ALTER TABLE "ChangelogEntry" ADD COLUMN IF NOT EXISTS "slug" TEXT;
CREATE INDEX IF NOT EXISTS "ChangelogEntry_published_lookup_idx" ON "ChangelogEntry"("first_published_at", "status", "audience");

-- Backfill 1: User baselineAt = createdAt
UPDATE "User" 
SET "baseline_at" = "createdAt" 
WHERE "baseline_at" IS NULL;

-- Backfill 2: ChangelogEntry status & firstPublishedAt (existing PUBLIC rows become PUBLISHED; zero entries disappear)
UPDATE "ChangelogEntry"
SET 
  "status" = CASE WHEN "visibility" = 'PUBLIC' THEN 'PUBLISHED' ELSE 'DRAFT' END,
  "first_published_at" = COALESCE("releaseDate", "createdAt")
WHERE "first_published_at" IS NULL;

-- Backfill 3: Skill firstPublishedAt (only for non-deprecated, visible skills)
UPDATE "Skill"
SET "first_published_at" = "createdAt"
WHERE "first_published_at" IS NULL AND "status" != 'deprecated';
```

### Skill Git History Audit (`evidence/raw/skill-git-dates.txt`)
Extracted from `git log --follow` for all 54 skills:
- Oldest skills in repository: `software-architect` (2026-07-12, commit `5105567`), `frontend-specialist` (2026-07-12).
- Latest added vertical skills: `model-intelligence` (2026-10-12, commit `5a466a3`), `finance-specialist` (2026-10-01, commit `5167879`).
- Hidden / draft skills: `alignment-guardian` and any draft/deprecated skills will remain `firstPublishedAt: NULL` until an operator publishes them.

---

## 6. Server-Evaluated Feature Flag Architecture (Amendment 7)

Instead of `NEXT_PUBLIC_` variables (which get baked into client JavaScript bundles at compile time):
1. **Server Evaluation:** Evaluated at request time from `process.env.FEATURE_UPDATES_V2 === "true"`.
2. **Prop Drilling from Server Components:** Evaluated in server page components (`skills/page.tsx`, `changelog/page.tsx`, `dashboard/layout.tsx`) and passed down as a typed boolean prop:
   ```tsx
   <SkillsClientWrapper updatesV2Enabled={isUpdatesV2Enabled()} ...>
   ```
3. **Rollback Procedure:** Set `FEATURE_UPDATES_V2=false` in deployment settings and trigger a redeploy. Zero code changes required for rollback.

---

## 7. Editorial Proposal Summary (Amendment 8)

Full editorial proposal provided in `docs/changelog-editorial-proposal.md`.
Summary breakdown (v3):
- **41 Total Stored Public Entries**
- **12 Recommended for PUBLIC:** Only entries with saved evidence proving the feature was actually exercised (e.g. #3 *"Deployment Policy Validator for Agents"*, #8 *"Support Portal & Developer Settings Hub"*, #14 *"GitHub Adapter & TypeScript SDK Foundation"*, #19 *"Outbound Network Boundary Protection"*, #22 *"New Vertical Skills for Finance, Hospitality & Tourism"*, #23 *"Developer API & Reference Documentation"*, #24 *"System Health Diagnostics & Circuit Breakers"*, #29 *"Automated Platform Health Probes"*, #30 *"Public Connectors Catalog API"*, #31 *"OAuth 2.0 Agent Authentication Service"*, #39 *"Content Security Policy & Browser Protections"*, #40 *"Early Access Waitlist Registration"*, #41 *"Curated Skill Registry Launch"*).
- **29 Recommended for INTERNAL:**
  - 16 developer chores (#7, #9, #10, #12, #13, #15, #18, #21, #26, #27, #32, #33, #34, etc.)
  - 1 duplicate (#36)
  - 12 unverified or WRITTEN-only features marked with `(preview)` titles: e.g. #1 *"Multi-Party Agent Deactivation Controls (preview)"*, #2 *"Physical Safety Policy Rules (preview)"*, #4 *"Connectors Dashboard Layout Refresh (preview)"*, #6 *"Background Email & Notification Pipeline (preview)"*, #11 *"Clickable Skill Cards & Refined Marquee (preview)"*, #16 *"Agent Verification & Audit Logging API (preview)"*, #17 *"Platform-Wide Interface & Theme Polish (preview)"*, #20 *"CLI Setup Wizard (preview)"*, #25 *"Catalog Caching & Request Coalescing (preview)"*, #28 *"Governance & Provenance Verification Tools for MCP (preview)"*, #35 *"Autonomous Search, Research & Publishing Tools (preview)"*, #37 *"Desktop Assistant MCP Setup (preview)"* (unverified assistant count omitted).
- **Unverified Claims Eliminated from Public Titles:**
  - #1: Removed "Consortium M-of-N Quorum"
  - #2: Removed "Humanoid & Embodied Robotics Governance"
  - #3: Renamed to "Deployment Policy Validator for Agents" (validator tested, not live production enforcement)
  - #37: Removed "12-Client MCP Ecosystem"
  - #38: Dropped "Interactive" from "Developer Getting Started Guide"

---

## 8. Comprehensive Test Plan (Amendment 9)

| Test ID | Test Scenario | Verification Condition |
|---|---|---|
| **T01** | Anonymous visitor on `/skills` | 0 NEW badges displayed for skills > 14 days old; only items < 14 days old show NEW. |
| **T02** | Brand-new account signup | 0 NEW badges displayed across all catalog cards (all items predate `baselineAt`). |
| **T03** | Existing user with cursor | Only items with `firstPublishedAt > cursor` AND within 14 days show NEW badge. |
| **T04** | Viewport cursor advance | Navigating to `/skills` renders cards; client fires `POST /api/user/section-views` with max rendered timestamp. |
| **T05** | Prefetch & GET safety | Hovering over nav link (`prefetch`) does NOT advance cursor in database. |
| **T06** | Changelog 60-day return | User absent for 60 days sees release notes published in those 60 days; 14-day limit does NOT drop them. |
| **T07** | Server-side banner dismissal | Authenticated user dismisses banner; cursor saved to DB; persists across private window / device switch without preferences cookie. |
| **T08** | Multi-device synchronization | Dismissing banner on Device A causes Device B to omit banner on next query. |
| **T09** | Publish during active session | New release published while user is browsing; next poll updates nav badge without breaking cursor. |
| **T10** | Same-timestamp items | Multiple skills published in the same release/commit with identical `firstPublishedAt` are all marked seen together. |
| **T11** | Critical vs Important notice | `importance: 'CRITICAL'` notices cannot be permanently dismissed until explicitly confirmed by the user. |
| **T12** | Negative auth on publish | Free/unauthenticated users calling `POST /api/changelog/publish` receive 401/403. |
| **T13** | RSS feed validity | `/api/changelog/feed.xml` outputs valid XML and contains ONLY entries with `status: 'PUBLISHED'` and `visibility: 'PUBLIC'`. |
| **T14** | ISR / Caching behavior | Anonymous catalog pages compute newness relative to request time or use 24-hour cache revalidation without stale badge retention. |
| **T15** | Backfill zero-loss audit | Running `migrate-updates-v2.sql` on a copy of production data leaves all 43 entries intact and accessible. |

---

## 9. Rollback & Emergency Plan

1. **Immediate Application Revert:**
   Set `FEATURE_UPDATES_V2=false` in environment and redeploy. Application falls back to legacy paths instantly.
2. **Database Reversion (if necessary):**
   The schema changes are 100% additive and nullable. No table drops are required.
   ```sql
   ALTER TABLE "Skill" DROP COLUMN IF EXISTS "first_published_at";
   ALTER TABLE "User" DROP COLUMN IF EXISTS "baseline_at";
   ALTER TABLE "ChangelogEntry" 
     DROP COLUMN IF EXISTS "first_published_at",
     DROP COLUMN IF EXISTS "status",
     DROP COLUMN IF EXISTS "user_title",
     DROP COLUMN IF EXISTS "user_summary",
     DROP COLUMN IF EXISTS "audience",
     DROP COLUMN IF EXISTS "importance",
     DROP COLUMN IF EXISTS "slug";
   ```


---

## 10. Phase 2 Implementation & Verification Results

### Implementation Status Matrix

| Step | Scope | Status | Evidence / Artifact |
|---|---|---|---|
| **(a) Data / Backfill SQL** | Additive columns (`firstPublishedAt`, `baselineAt`, `status`, `userTitle`, `userSummary`, `audience`, `importance`, `slug`) | **COMPLETED (NOT RUN)** | `scripts/migrate-updates-v2.sql` |
| **(b) Newness Logic + Tests** | Pure `isItemNewV2` with 14d catalog age gate, `max(baselineAt, cursor)` floor, and anon age-gate-only | **COMPLETED & TESTED** | `platform/src/lib/new-badge.test.ts` (15/15 passed)<br>`evidence/raw/new-badge-v2-tests.txt` (SHA `0c7164cb`) |
| **(c) Skill / Marketplace Badges** | Fix anon `lastViewedAt = undefined`, apply V2 logic to `SkillCard`, activate `MarketplaceBrowser` badge | **COMPLETED & VERIFIED** | `platform/src/components/SkillCard.tsx`<br>`platform/src/app/skills/page.tsx`<br>`platform/src/app/marketplace/MarketplaceBrowser.tsx`<br>`platform/src/hooks/useSectionViewTracker.ts` (1s dwell + immediate nav refresh) |
| **(d) Nav Counts Bugfix** | Eliminate null-cursor drop in `/api/user/new-content`; eliminate `new Date(0)` in `section-updates.ts` | **COMPLETED & VERIFIED** | `platform/src/app/api/user/new-content/route.ts`<br>`platform/src/lib/section-updates.ts` (22/22 unit tests passed) |
| **(e) Banner Content** | Plain-language user-facing banner | **ON HOLD** | Awaiting Joshua's draft text for catch-up digest entry (`v7.1`) |
| **(f) Entry Text** | Plain-language user titles & summaries | **ON HOLD** | Editorial proposal v3 saved: `evidence/raw/editorial-table-v3.txt` (SHA `1141967c`) |

---

### Playwright Live Verification (`FEATURE_UPDATES_V2=true`)

Automated verification run against the local server with `FEATURE_UPDATES_V2=true`:
- Evidence Label: `verify-brief8-v2-badges`
- Evidence Artifact: `evidence/raw/verify-brief8-v2-badges.txt` (SHA-256 `a56a575f`)

| User Scenario | Before Fix (V1) | After Fix (V2) | Expected | Status | Screenshot Artifact |
|---|---|---|---|---|---|
| **(A) Anonymous Visitor** (`/skills`) | 54 / 54 (100%) | **0 / 54 (0%)** | 0 | **PASS** | `evidence/raw/v2-anonymous-skills.png` |
| **(B) Brand-New Account** (`/skills`) | 54 / 54 (100%) | **0 / 54 (0%)** | 0 | **PASS** | `evidence/raw/v2-brand-new-account-skills.png` |
| **(C) Existing Account with Cursor** (`/skills`) | 0 / 54 (0%) | **0 / 54 (0%)** | 0 | **PASS** | `evidence/raw/v2-existing-account-skills.png` |
| **(D) Marketplace Browser** (`/marketplace`) | 0 (dead code) | **0 / 54 (0%)** | 0 | **PASS** | `evidence/raw/v2-marketplace.png` |
