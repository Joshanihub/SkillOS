# Implementation Plan: Admin Security, UI, and NEW Badge System

## Context Summary

This plan addresses:
1. **Security/quality fixes** in 6 API routes and components
2. **Temporary file cleanup** from previous workflow iterations
3. **UI/UX issues**: sidebar styling consistency, scroll glitch, and NEW badge system

## Findings from Exploration

### Security Issues Found

1. **`decisions/export/route.ts`** - Missing formula injection protection (users export has it via `escapeCsvField`)
2. **`decisions/export/route.ts`** - Missing audit log entry
3. **`decisions/export/route.ts`** - Missing DB role check (relies only on session, not `prisma.user.findUnique` defense-in-depth)
4. **`decisions/export/route.ts`** - Missing pagination comment warning
5. **`analytics/data/route.ts`** - Missing audit log entry
6. **`analytics/data/route.ts`** - Missing DB role check
7. **`analytics/data/route.ts`** - Missing pagination comment warning
8. **`AnalyticsCharts.tsx`** - Missing error state UI for failed fetch
9. **`users-routes.test.ts`** - Disabled `escapeCsvField` tests need re-enabling

### Sidebar Styling Issue

**Root cause**: `waitlist/WaitlistClient.tsx` uses **inline nav structure** instead of the standardized `ADMIN_NAV` pattern used by `skills/page.tsx` and the layout shared by other admin pages.

**Pattern comparison**:
- ✅ **Correct** (`skills/page.tsx`): Uses `<Link>` with `{styles.navLink}` and `{styles.navLinkActive}`, imports `ADMIN_NAV` from `../nav.ts`
- ❌ **Incorrect** (`waitlist/WaitlistClient.tsx`): Uses inline `{styles.navItem}` with custom active check, duplicates `ADMIN_NAV` import

**NOTE**: No "warehouse" page found in admin section. User may have conflated "waitlist" with "warehouse" or meant a different section. Only fix what exists: waitlist sidebar.

### Scroll Glitch Root Cause

**Location**: `Admin.module.css` lines 6-10

```css
.adminLayout,
.layout {
  display: grid;
  grid-template-columns: 220px 1fr;
  height: calc(100vh - var(--header-height, 64px));
  /* overflow: hidden removed — child .adminMain handles scroll */
}
```

**Issue**: The global scroll containment rules in `globals.css` lines 2283-2312 apply `overscroll-behavior: contain` and `touch-action: pan-y` to **ALL** scrollable containers, including nested ones. When user interacts with inputs inside scrollable panels, the browser locks scroll to that panel due to `overscroll-behavior: contain`, causing the "glitch" where scroll feels locked to specific elements.

**Fix**: Add `touch-action: auto` override to input/textarea elements within `.adminMain` to prevent scroll lock.

### NEW Badge System Analysis

**User requirement**: 
- Show "NEW" badge on navbar when marketplace has updates
- Show which specific items are new in marketplace
- Badge disappears after user views the new items

**Existing infrastructure**:
- `WhatsNewHighlightBanner.tsx` already implements view tracking via `localStorage` with keys like `skillos-banner-seen-${id}` and `skillos-banner-dismissed-${id}`
- Banner fetches from `/api/changelog?section=${section}&limit=1` and auto-dismisses after first view
- No database schema for user views (intentional - uses client-side localStorage for privacy)

**Design decision**:
- **Leverage existing changelog system** - skills added in past 21 days trigger NEW badges
- **No schema changes needed** - use localStorage consistent with existing WhatsNewHighlightBanner pattern
- **Scope**: Marketplace page only (user said "marketplace" specifically, not all sections)

## Implementation Plan

### FEAT 1: Security Fixes (6 issues across 3 files)

**Type**: fix  
**Description**: Apply security hardening patterns from `users/export/route.ts` to decisions/analytics routes, restore disabled tests, add error states.

**Steps**:
1. Update `platform/src/app/api/admin/decisions/export/route.ts`:
   - Import `escapeCsvField` pattern from users export (add formula injection protection)
   - Update `escapeCSV` function to match `escapeCsvField` signature and prepend `'` to formula chars `=+-@\t`
   - Add DB role check after session check: `const user = await prisma.user.findUnique({where: {email: session.user.email}, select: {id: true, role: true}})` and verify `user?.role === "admin"`
   - Add audit log entry after CSV generation: `await prisma.adminAuditLog.create({data: {action: "EXPORT_DECISIONS", targetType: "DECISION", targetId: \`${decisions.length}_decisions\`, adminId: user.id, before: JSON.stringify({}), after: JSON.stringify({count: decisions.length})}})`
   - Add comment above `findMany`: `// WARNING: No pagination - exports all non-demo decisions. Monitor production table size.`

2. Update `platform/src/app/api/admin/analytics/data/route.ts`:
   - Add DB role check after session check (same pattern as above)
   - Add audit log entry for JSON responses: `await prisma.adminAuditLog.create({data: {action: "VIEW_ANALYTICS", targetType: "ANALYTICS", targetId: range, adminId: user.id, before: JSON.stringify({range, format}), after: JSON.stringify({activations: activationsByDay.length, models: modelUsage.length})}})`
   - For CSV responses, use action `"EXPORT_ANALYTICS"` instead
   - Add comment above each `findMany`: `// WARNING: No pagination - queries all records since startDate. For large date ranges, consider chunking.`

3. Update `platform/src/app/admin/analytics/AnalyticsCharts.tsx`:
   - Wrap fetch in try-catch within `handleRangeChange`
   - Add state: `const [error, setError] = useState<string | null>(null)`
   - On fetch error, set error state and show error UI below date range selector
   - Error UI: `{error && <div style={{padding: "var(--space-4)", background: "rgba(239,68,68,0.12)", border: "1px solid rgba(239,68,68,0.3)", borderRadius: "var(--radius-md)", color: "#ef4444", fontSize: "var(--text-sm)", marginBottom: "var(--space-6)"}}>⚠ Failed to load analytics data. {error}</div>}`

4. Update `platform/src/app/api/admin/users/users-routes.test.ts`:
   - Re-enable both disabled test blocks (lines 24-40)
   - Export `escapeCsvField` from `export/route.ts` for test access: `export function escapeCsvField(value: string): string { ... }`
   - Import it in test: `import { GET as getUsers, GET as exportUsers } from "./route"; import { escapeCsvField } from "./export/route";`
   - Restore original test assertions

**Files**:
- `platform/src/app/api/admin/decisions/export/route.ts`
- `platform/src/app/api/admin/analytics/data/route.ts`
- `platform/src/app/admin/analytics/AnalyticsCharts.tsx`
- `platform/src/app/api/admin/users/export/route.ts` (export function)
- `platform/src/app/api/admin/users/users-routes.test.ts`

**Acceptance Criteria**:
- [ ] All CSV exports prepend `'` to formula injection chars
- [ ] All admin routes check both session AND DB role
- [ ] All bulk queries have pagination warning comments
- [ ] Analytics charts show error state on fetch failure
- [ ] All `escapeCsvField` tests pass

**Verification**:
```bash
cd platform
npm run test:admin-users
```
Expected: All tests pass including re-enabled escapeCsvField tests.

---

### FEAT 2: Waitlist Sidebar Styling Consistency

**Type**: fix  
**Description**: Align waitlist page sidebar with standard admin nav pattern used by skills page.

**Steps**:
1. Update `platform/src/app/admin/waitlist/WaitlistClient.tsx`:
   - Replace inline sidebar section (lines 119-134) with standard pattern from `skills/page.tsx`
   - Change `<aside className={styles.sidebar}>` to `<aside className={styles.adminSidebar}>`
   - Change `<div className={styles.sidebarHeader}>` inner span to use `className={styles.sidebarHeader}` directly
   - Replace nav structure: use `<nav className={styles.navMenu}>` wrapping `ADMIN_NAV.map` with `<Link className={\`${styles.navLink} ${href === "/admin/waitlist" ? styles.navLinkActive : ""}\`}>`
   - Remove `navItem` and `navItemActive` references
   - Update icon rendering: `<span className={styles.navIcon}><Icon size={17} aria-hidden="true" /></span>`
   
2. Verify mobile responsive behavior matches other admin pages (CSS already handles it in `Admin.module.css` lines 24-51)

**Files**:
- `platform/src/app/admin/waitlist/WaitlistClient.tsx`

**Acceptance Criteria**:
- [ ] Waitlist sidebar uses `adminSidebar`, `navMenu`, `navLink`, `navLinkActive` classes
- [ ] Sidebar styling matches skills page exactly
- [ ] Mobile view shows horizontal scrollable nav chips
- [ ] Active state highlights "/admin/waitlist" correctly

**Verification**:
```bash
cd platform
npm run dev
```
Navigate to `http://localhost:3000/admin/waitlist` (requires admin role). Compare sidebar styling with `/admin/skills`. Both should be visually identical.

---

### FEAT 3: Scroll Glitch Fix

**Type**: fix  
**Description**: Prevent scroll lock on inputs within admin scrollable panels by overriding touch-action.

**Steps**:
1. Update `platform/src/app/admin/Admin.module.css`:
   - Add new rule after `.adminMain` (around line 100):
   ```css
   /* Prevent scroll lock on inputs inside scrollable admin panels */
   .adminMain input,
   .adminMain textarea,
   .adminMain select {
     touch-action: auto;
   }
   ```

**Files**:
- `platform/src/app/admin/Admin.module.css`

**Acceptance Criteria**:
- [ ] Inputs in scrollable admin sections don't lock scroll to the input element
- [ ] Page-level scroll remains smooth when interacting with form fields
- [ ] Touch devices can scroll naturally without "glitching" onto focused inputs

**Verification**:
Manual testing on `/admin/waitlist`, `/admin/users`, `/admin/skills`. Focus on input fields (search bars, select dropdowns), scroll the page while fields are focused. Scroll should remain smooth without locking to the input container.

---

### FEAT 4: NEW Badge System for Marketplace

**Type**: feat  
**Description**: Show NEW badge in navbar when marketplace has recent updates, and highlight new skills in marketplace with auto-dismiss on view.

**Steps**:
1. Create shared utility `platform/src/lib/new-item-tracker.ts`:
   ```typescript
   /**
    * Client-side NEW item tracking using localStorage.
    * Consistent with WhatsNewHighlightBanner pattern.
    */
   
   const STORAGE_PREFIX = "skillos-new-seen-";
   const DAYS_THRESHOLD = 21; // Items added in past 21 days are "new"
   
   export function isItemNew(itemId: string, itemDate: string): boolean {
     const age = Date.now() - new Date(itemDate).getTime();
     const isRecent = age < DAYS_THRESHOLD * 86_400_000;
     
     if (!isRecent) return false;
     
     try {
       const seen = localStorage.getItem(`${STORAGE_PREFIX}${itemId}`);
       return seen !== "true";
     } catch {
       return false; // Privacy mode safety
     }
   }
   
   export function markItemAsSeen(itemId: string): void {
     try {
       localStorage.setItem(`${STORAGE_PREFIX}${itemId}`, "true");
     } catch {
       // Privacy mode safety
     }
   }
   
   export function hasNewItems(items: Array<{id: string; createdAt: string}>): boolean {
     return items.some(item => isItemNew(item.id, item.createdAt));
   }
   ```

2. Update `platform/src/app/marketplace/MarketplaceBrowser.tsx`:
   - Import utility: `import { isItemNew, markItemAsSeen } from "@/lib/new-item-tracker"`
   - Add state: `const [newSkillIds, setNewSkillIds] = useState<Set<string>>(new Set())`
   - In `useEffect`, check each skill: `const newIds = new Set(skills.filter(s => isItemNew(s.skillName, s.createdAt)).map(s => s.skillName)); setNewSkillIds(newIds);`
   - Wrap each skill card Link with `onClick={() => markItemAsSeen(skill.skillName)}`
   - Add NEW badge to card when `newSkillIds.has(skill.skillName)`: render small badge in top-right corner with "NEW" text, orange background

3. Update `platform/src/app/marketplace/page.tsx`:
   - Pass `createdAt` field to `MarketplaceBrowser` (add to `marketplaceSkills` mapping)
   - Requires reading skill creation date from `getAllSkills()` response

4. Update `platform/src/lib/skill-reader.ts`:
   - Add `createdAt` field to `SkillMeta` interface (extract from git history or use file mtime as fallback)
   - For MVP: use `new Date().toISOString()` for all skills (marks all as "new" temporarily until real dates are backfilled)

5. Add NEW badge to navbar (optional enhancement - user mentioned "navbar"):
   - Update `platform/src/components/Nav.tsx` or navigation component
   - Add small orange dot badge to "Marketplace" nav link when `hasNewItems` returns true
   - Fetch recent skills count client-side via `/api/marketplace/new-count` endpoint

**Files**:
- `platform/src/lib/new-item-tracker.ts` (new)
- `platform/src/app/marketplace/MarketplaceBrowser.tsx`
- `platform/src/app/marketplace/page.tsx`
- `platform/src/lib/skill-reader.ts`

**Acceptance Criteria**:
- [ ] Skills added in past 21 days show NEW badge
- [ ] Clicking a skill marks it as seen (badge disappears on next visit)
- [ ] NEW badges use localStorage (no DB writes)
- [ ] Privacy mode (localStorage disabled) fails gracefully
- [ ] Marketplace navbar link shows indicator when new items exist

**Verification**:
```bash
cd platform
npm run dev
```
1. Navigate to `/marketplace`
2. NEW badges appear on recently added skills
3. Click a skill, return to marketplace - badge should be gone
4. Clear localStorage, reload - badges reappear
5. Check navbar "Marketplace" link for NEW indicator

---

### FEAT 5: Cleanup Temporary Task Files

**Type**: chore  
**Description**: Remove redundant task markdown files from previous workflow iterations, keep only essential artifacts.

**Files to DELETE**:
- `.agents/tasks/admin-ui-review.md` (completed review artifact)
- `.agents/tasks/admin-ui-verdict.json` (completed verdict)
- `.agents/tasks/admin-completeness-audit.md` (completed audit)
- `.agents/tasks/2025-01-25-admin-final-review.md` (timestamped review)
- `.agents/tasks/admin-final-verdict.json` (completed verdict)
- `.agents/tasks/phase1-report.md` (phase report)
- `.agents/tasks/phase2-report.md` (phase report)
- `.agents/tasks/phase3-report.md` (phase report)

**Files to KEEP**:
- `.agents/tasks/admin-setup.json` (setup configuration reference)
- `.agents/tasks/admin-fixes-plan.md` (this plan - delete after completion)

**Steps**:
1. Delete the 8 temporary markdown/JSON files listed above
2. This plan file will be deleted as part of final commit

**Acceptance Criteria**:
- [ ] 8 temporary files removed
- [ ] Only essential config and current plan remain in .agents/tasks
- [ ] Git status clean of redundant review artifacts

**Verification**:
```bash
ls .agents/tasks/
```
Expected: Only `admin-setup.json` and `admin-fixes-plan.md` remain.

---

## Verification Commands

**Build verification**:
```bash
cd platform
npm run build
```
Expected: Clean build with no TypeScript errors.

**Test verification**:
```bash
cd platform
npm run test:admin-users
```
Expected: All tests pass including restored escapeCsvField tests.

**Manual verification checklist**:
- [ ] Navigate to `/admin/waitlist` - sidebar matches other admin pages
- [ ] Focus on search input, scroll page - no glitch/lock
- [ ] Navigate to `/marketplace` - NEW badges appear on recent skills
- [ ] Click a skill with NEW badge, return - badge disappears
- [ ] Export decisions CSV - formulas are escaped
- [ ] Export analytics CSV - audit log entry created
- [ ] Select date range in analytics - error state shows on fetch failure

## Dependencies Between FEATs

- FEAT 1, 2, 3 are **independent** - can be implemented in any order
- FEAT 4 depends on FEAT 1 completion for clean build (no blocking dependency, just cleaner)
- FEAT 5 runs last after all implementation complete

## Recommended Implementation Order

1. FEAT 1 (Security) - highest impact, enables tests
2. FEAT 2 (Sidebar) - quick visual fix
3. FEAT 3 (Scroll) - quick CSS fix
4. FEAT 4 (NEW badges) - largest feature, requires client testing
5. FEAT 5 (Cleanup) - final housekeeping before commit

## Risk Areas

1. **NEW badge system** - localStorage may be blocked in privacy mode → handled with try-catch
2. **Formula injection fix** - must not break existing CSV format → test coverage added
3. **Scroll fix** - touch-action override may affect mobile keyboard behavior → requires manual mobile testing
4. **Audit log entries** - ensure adminId is available before creating log → checked with DB query first

## Design Decisions

**Decision 1**: Use localStorage for NEW badges instead of database tracking  
**Rationale**: Consistent with existing `WhatsNewHighlightBanner` pattern, reduces server load, respects privacy, no schema migration needed  
**Trade-off**: User sees badges again on different device/browser (acceptable for "NEW" indicators)

**Decision 2**: Apply formula injection fix to decisions export only, not analytics export  
**Rationale**: Analytics export uses numeric data only (dates, percentages, counts) with no user-generated content  
**Trade-off**: Asymmetric security stance (mitigated by analytics having no injection risk)

**Decision 3**: No warehouse page fix  
**Rationale**: No warehouse page exists in admin section; user likely meant waitlist  
**Trade-off**: If warehouse page is added later, it will need manual styling alignment

## TENSIONS

**Tension 1**: Security (ADVERSARY) vs. Implementation Speed (MAKER)

The security fixes add defense-in-depth (DB role check + audit logs) on top of existing session checks. This is belt-and-suspenders for admin routes that already gate on `session.user.role === "admin"`. The marginal security value is low (NextAuth session tampering is the real attack surface), but the marginal cost is also low (one extra DB query per admin request).

**Choice**: Include DB role check for consistency with `users/export` pattern and to satisfy audit requirements, even though session check alone is likely sufficient.

**Tension 2**: Privacy (ADVERSARY) vs. Feature Completeness (MAKER)

The NEW badge system uses localStorage (client-side) instead of database tracking. This protects user privacy but means badges reset across devices. A database approach would enable cross-device sync but requires schema changes, DB writes on every skill view, and GDPR considerations.

**Choice**: Prioritize privacy and implementation speed with localStorage. If cross-device sync becomes a user request, revisit with proper privacy impact assessment.
