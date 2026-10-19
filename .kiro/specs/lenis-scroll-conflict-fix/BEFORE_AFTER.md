# Before & After Comparison

## The Problem

Elements like `<aside>` and `<pre>` were getting `data-lenis-prevent="true"` even when they weren't scrollable, creating "dead zones" where smooth scroll wouldn't work.

## Key Changes

### Change 1: Removed Lenis Constructor `prevent` Callback

#### BEFORE (Lines 149-164)
```typescript
const lenis = new Lenis({
  duration: 1.2,
  easing: (t: number) => Math.min(1, 1.001 - Math.pow(2, -10 * t)),
  smoothWheel: true,
  touchMultiplier: 2,
  prevent: (node) => {
    // This option doesn't exist in Lenis 1.0.42
    let current: HTMLElement | null = node as HTMLElement;
    while (current && current !== document.body) {
      if (
        current.hasAttribute?.("data-lenis-prevent") ||
        current.hasAttribute?.("data-lenis-prevent-wheel") ||
        current.hasAttribute?.("data-lenis-prevent-touch")
      ) {
        return true;
      }
      current = current.parentElement;
    }
    return false;
  },
});
```

#### AFTER
```typescript
const lenis = new Lenis({
  duration: 1.2,
  easing: (t: number) => Math.min(1, 1.001 - Math.pow(2, -10 * t)),
  smoothWheel: true,
  touchMultiplier: 2,
});
```

**Why**: The `prevent` option doesn't exist in Lenis 1.0.42. Lenis natively checks for `data-lenis-prevent` in its source code.

---

### Change 2: Fixed scanDom() - Selective Marking

#### BEFORE (Lines 100-103)
```typescript
const scanDom = () => {
  document.querySelectorAll<HTMLElement>(
    'aside, pre, textarea, [role="dialog"], [class*="sidebar"], ...'
  ).forEach((el) => el.setAttribute("data-lenis-prevent", "true"));
};
```

**Problem**: Marks ALL aside and pre elements, even non-scrollable ones.

#### AFTER (Lines 100-108)
```typescript
const scanDom = () => {
  // Only mark TEXTAREA and [role="dialog"] by default
  document.querySelectorAll<HTMLElement>(
    'textarea, [role="dialog"]'
  ).forEach((el) => el.setAttribute("data-lenis-prevent", "true"));
  
  // For class patterns, check if actually scrollable
  document.querySelectorAll<HTMLElement>(
    '[class*="sidebar"], [class*="Sidebar"], [class*="tableWrap"], ...'
  ).forEach((el) => markScrollable(el));
};
```

**Fix**: Only TEXTAREA and dialogs get automatic marking. Everything else goes through `markScrollable()` which checks for actual overflow.

---

### Change 3: Fixed MutationObserver - Conditional Marking

#### BEFORE (Lines 108-121)
```typescript
const observer = new MutationObserver((mutations) => {
  for (const m of mutations) {
    m.addedNodes.forEach((node) => {
      if (node instanceof HTMLElement) {
        if (
          node.getAttribute?.("role") === "dialog" ||
          node.classList?.value?.includes("modal") ||
          node.classList?.value?.includes("sidebar") ||
          node.classList?.value?.includes("table") ||
          node.tagName === "PRE"
        ) {
          node.setAttribute("data-lenis-prevent", "true");
        }
      }
    });
  }
});
```

**Problem**: Marks PRE, modal, sidebar, table by tag/class alone without checking scrollability.

#### AFTER (Lines 113-133)
```typescript
const observer = new MutationObserver((mutations) => {
  for (const m of mutations) {
    m.addedNodes.forEach((node) => {
      if (node instanceof HTMLElement) {
        // Always mark dialogs and textareas
        if (
          node.getAttribute?.("role") === "dialog" ||
          node.tagName === "TEXTAREA"
        ) {
          node.setAttribute("data-lenis-prevent", "true");
        }
        // For others, check if actually scrollable
        else if (
          node.classList?.value?.includes("modal") ||
          node.classList?.value?.includes("sidebar") ||
          node.classList?.value?.includes("table") ||
          node.tagName === "PRE" ||
          node.tagName === "ASIDE"
        ) {
          markScrollable(node);
        }
      }
    });
  }
});
```

**Fix**: Only dialogs/textareas get automatic marking. Modal, sidebar, table, pre, aside go through `markScrollable()` check.

---

### Change 4: Updated markScrollable() Logic

#### BEFORE (Line 71)
```typescript
if (isScrollY || isScrollX || el.tagName === "PRE" || el.tagName === "TEXTAREA" || el.getAttribute("role") === "dialog") {
  el.setAttribute("data-lenis-prevent", "true");
  return true;
}
```

**Problem**: PRE automatically marked regardless of scrollability.

#### AFTER (Line 71)
```typescript
// Mark as prevented only if element is ACTUALLY scrollable OR is textarea/dialog
if (isScrollY || isScrollX || el.tagName === "TEXTAREA" || el.getAttribute("role") === "dialog") {
  el.setAttribute("data-lenis-prevent", "true");
  return true;
}
```

**Fix**: PRE no longer automatically marked. Only marked if it has `overflow: auto/scroll` AND content exceeding container.

---

## Impact Summary

### Elements That Were Incorrectly Marked (FIXED)
- ❌ `<aside class="problemPanel">` with no overflow
- ❌ `<pre>` with short code (no overflow)
- ❌ Any element matching class patterns but not scrollable

### Elements Still Correctly Marked
- ✅ `<textarea>` - always marked (native input scroll)
- ✅ `[role="dialog"]` - always marked (independent scroll)
- ✅ Elements with overflow AND content exceeding container
- ✅ Class patterns like `*sidebar*` IF they're scrollable

## Result

Non-scrollable aside and pre elements now participate in Lenis smooth scroll, eliminating the "repelling" dead zones users experienced.
