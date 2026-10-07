# Admin dashboard scroll and layout fixes

The previous step fixed three layout and styling issues in the SkillOS admin dashboard: scroll container overflow, a missing CSS class reference, and a grid structure misalignment. The changes touch layout CSS for the admin frame, owner cockpit card styles, and JSX structure for the AI Assistant telemetry section.

**Watch for:** None — all three target issues are resolved with no regressions or blocking concerns.

**Verdict**: APPROVED

## High-level view

The admin layout now establishes a bounded scroll container by switching from `min-height` to `height` on the layout grid and adding `overflow-y: auto` to the main content area. The sidebar sticky positioning and mobile responsive breakpoints remain intact.

The missing `.card` class is now defined in `Owner.module.css` as an alias of `.cockpitCard`, providing the full set of layout properties required by the AI Assistant telemetry card.

The "AI Assistant UX & Recovery Telemetry" section was moved outside the two-column grid that wraps the Registry/Model and Investor/Legal card pairs, preventing it from being forced into a third column slot. It now renders as a full-width block below the grid.

Mobile responsive rules at `max-width: 768px` are preserved without modification.

<details>
<summary>Issues (0)</summary>

No blocking concerns or action items.

</details>

<details>
<summary>Details</summary>

## Scroll container fix in Admin.module.css

The admin layout establishes a grid with sidebar and main content area. The original implementation used `min-height: calc(100vh - var(--header-height, 64px))` on the layout container, which allowed the container to grow beyond viewport height and prevented the scroll behavior from activating on the main content area.

The fix changes `.adminLayout` and `.layout` from `min-height` to `height: calc(100vh - var(--header-height, 64px))`, establishing a fixed-height container that matches the viewport minus the header. The `.adminMain` / `.main` selector gains `overflow-y: auto`, creating the scroll region for the dashboard content.

```css
.adminLayout,
.layout {
  display: grid;
  grid-template-columns: 220px 1fr;
  height: calc(100vh - var(--header-height, 64px));
  overflow: hidden;
}

.adminMain,
.main {
  padding: var(--space-8);
  overflow-y: auto;
  overflow-x: hidden;
  overscroll-behavior: contain;
  -webkit-overflow-scrolling: touch;
  min-width: 0;
  flex: 1;
}
```

## Missing .card class in Owner.module.css

The `page.tsx` JSX references `className={styles.card}` for the AI Assistant telemetry section, but the original `Owner.module.css` did not export a `.card` rule.

The fix adds a `.card` class definition at the bottom of the stylesheet, structured as an exact alias of `.cockpitCard`:

```css
.card {
  background: var(--surface-0);
  border: 1px solid var(--surface-2);
  border-radius: var(--radius-lg);
  padding: var(--space-6);
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
}
```

## AI Assistant telemetry section structure in page.tsx

The "AI Assistant UX & Recovery Telemetry" card was originally placed as a third child inside the `gridTwoCol` div that wraps the "AI Workforce" and "Decision Log" cards. CSS Grid with `grid-template-columns: 1fr 1fr` creates two equal columns; a third child wraps to a new row but occupies only the first column, producing visual asymmetry.

The fix moves the entire AI Assistant telemetry `<div>` outside and below the closing `</div>` tag of the second `gridTwoCol` section. It now renders as a full-width block after all two-column card pairs.

</details>

<details>
<summary>File map</summary>

**3 files changed:**

- `platform/src/app/admin/Admin.module.css` — Changed `.adminLayout` / `.layout` from `min-height` to `height`; added `overflow-y: auto` to `.adminMain` / `.main`
- `platform/src/app/admin/owner/Owner.module.css` — Added `.card` class as alias of `.cockpitCard`
- `platform/src/app/admin/owner/page.tsx` — Moved AI Assistant telemetry section outside the second `gridTwoCol` closing tag

Full diff available via `git diff HEAD~1 HEAD` in the workspace root.

</details>
