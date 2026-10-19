# Lenis Scroll Conflict - Fix Applied

## Issue Summary

Users experienced scroll conflicts on marketing pages where elements with `data-lenis-prevent="true"` were not scrolling when they should have been using smooth scroll.

## Root Cause Analysis Journey

### Initial Hypothesis (INCORRECT)
We initially believed Lenis wasn't respecting `data-lenis-prevent` attributes and needed a `prevent` callback to check for them.

### Actual Root Cause (CORRECT)
Investigation revealed:
1. **Lenis 1.0.42 NATIVELY respects** `data-lenis-prevent` attributes - it's built into the library
2. **The `prevent` callback option doesn't exist** in version 1.0.42 (added in later versions)
3. **The real bug**: `scanDom()` and `MutationObserver` were BLINDLY marking ALL `<aside>` and `<pre>` elements with `data-lenis-prevent="true"` WITHOUT checking if they were actually scrollable
4. **User confirmation**: Removing `data-lenis-prevent` from non-scrollable elements fixed the issue

## Affected Elements Examples

```html
<!-- These were being marked but are NOT scrollable -->
<aside class="page-module__NXt0rW__problemPanel" data-lenis-prevent="true">
  <!-- Static content, no overflow -->
</aside>

<pre style="..." data-lenis-prevent="true">
  <code><!-- Short code snippet, no overflow --></code>
</pre>
```

## Changes Applied

### File: `platform/src/components/LenisProvider.tsx`

#### 1. Removed Unsupported `prevent` Callback (Lines 149-164)
**Before:**
```typescript
const lenis = new Lenis({
  duration: 1.2,
  easing: (t: number) => Math.min(1, 1.001 - Math.pow(2, -10 * t)),
  smoothWheel: true,
  touchMultiplier: 2,
  prevent: (node) => {
    // This option doesn't exist in Lenis 1.0.42 - silently ignored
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

**After:**
```typescript
const lenis = new Lenis({
  duration: 1.2,
  easing: (t: number) => Math.min(1, 1.001 - Math.pow(2, -10 * t)),
  smoothWheel: true,
  touchMultiplier: 2,
});
```

#### 2. Fixed `scanDom()` - Selective Marking (Lines 100-108)
**Before (BLANKET MARKING):**
```typescript
const scanDom = () => {
  document.querySelectorAll<HTMLElement>(
    'aside, pre, textarea, [role="dialog"], [class*="sidebar"], ...'
  ).forEach((el) => el.setAttribute("data-lenis-prevent", "true"));
};
```

**After (CONDITIONAL MARKING):**
```typescript
const scanDom = () => {
  // Only mark TEXTAREA and [role="dialog"] by default (always need native scroll)
  document.querySelectorAll<HTMLElement>(
    'textarea, [role="dialog"]'
  ).forEach((el) => el.setAttribute("data-lenis-prevent", "true"));
  
  // For other elements, check if they're actually scrollable using markScrollable()
  document.querySelectorAll<HTMLElement>(
    '[class*="sidebar"], [class*="Sidebar"], [class*="tableWrap"], ...'
  ).forEach((el) => markScrollable(el));
};
```

#### 3. Fixed `MutationObserver` - Check Before Marking (Lines 113-133)
**Before (TAG/CLASS MATCHING):**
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

**After (CONDITIONAL MARKING):**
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
        // For modals, sidebars, tables, pre, aside: check if actually scrollable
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

#### 4. Updated `markScrollable()` Logic (Line 71)
**Before:**
```typescript
if (isScrollY || isScrollX || el.tagName === "PRE" || el.tagName === "TEXTAREA" || el.getAttribute("role") === "dialog") {
  el.setAttribute("data-lenis-prevent", "true");
  return true;
}
```

**After:**
```typescript
// Mark as prevented only if element is ACTUALLY scrollable OR is textarea/dialog
if (isScrollY || isScrollX || el.tagName === "TEXTAREA" || el.getAttribute("role") === "dialog") {
  el.setAttribute("data-lenis-prevent", "true");
  return true;
}
```

Removed `PRE` from automatic marking - now only marked if it has actual overflow.

## Behavior After Fix

### Elements That Will Be Marked (data-lenis-prevent)
✅ `<textarea>` - always (native scroll for text input)
✅ `[role="dialog"]` - always (dialogs need independent scroll)
✅ Elements with `overflow: auto/scroll` AND content exceeding container (verified scrollable)
✅ Elements with class patterns like `*sidebar*`, `*tableWrap*`, etc. IF they're actually scrollable

### Elements That Won't Be Marked
✅ `<aside>` without overflow - uses Lenis smooth scroll
✅ `<pre>` without overflow - uses Lenis smooth scroll  
✅ Any element without actual scrollable overflow - uses Lenis smooth scroll

## Testing

### Manual Verification Steps
1. Navigate to marketing pages with the affected elements
2. Hover over `<aside class="problemPanel">` - should smooth scroll with page
3. Hover over `<pre>` with short code - should smooth scroll with page
4. Hover over actually scrollable sidebar - should have native scroll
5. Open dialog modal with scrollable content - should have native scroll

### Expected Results
- ✅ Non-scrollable aside/pre elements use Lenis smooth scroll (no more dead zones)
- ✅ Actually scrollable containers get native scroll  
- ✅ TEXTAREA and dialogs always get native scroll
- ✅ Event-driven detection continues to work for dynamic content

## Files Modified
- `platform/src/components/LenisProvider.tsx` - Fixed scanDom, MutationObserver, removed prevent callback, updated markScrollable logic

## Lessons Learned
1. **Verify library capabilities** before implementing workarounds - Lenis already supported what we needed
2. **Test removal before addition** - the fix was removing over-eager marking, not adding new logic
3. **Blanket rules have edge cases** - marking by tag name alone was too broad
4. **User feedback is gold** - "removing data-lenis-prevent fixed it" pointed to the real issue immediately
