# Bug Condition Exploration Test Results

## Test Execution Date
Test run on unfixed code (before implementing the prevent callback fix).

## Summary
**Total Tests:** 6  
**Passed:** 1 (Property-based generator test passed by finding counterexamples)  
**Failed:** 5 (Confirming the bug exists)

## Bug Confirmation
✅ **Bug confirmed across multiple scenarios**. Elements with `data-lenis-prevent` attributes DO NOT scroll natively - scrollTop and scrollLeft values remain 0 after wheel events are dispatched.

## Counterexamples Found

### 1. Modal Dialog Test
**Test:** `Bug Condition Exploration: Modal dialog with data-lenis-prevent should allow native scroll`

**Result:** ❌ FAILED (Expected behavior: scroll should occur)

**Counterexample:**
```
Modal with data-lenis-prevent does not scroll.
Expected scrollTop to change from 0, but remained 0.
This confirms the bug: Lenis blocks scroll on prevented elements.
```

**Analysis:** Modal dialogs marked with `data-lenis-prevent="true"` do not scroll when wheel events are dispatched over them. The scrollTop property remains at 0, confirming that Lenis is intercepting scroll events even though the element should be excluded.

---

### 2. Code Block (Pre) Horizontal Scroll Test
**Test:** `Bug Condition Exploration: Code block (pre) with data-lenis-prevent should allow horizontal scroll`

**Result:** ❌ FAILED

**Counterexample:**
```
Code block with data-lenis-prevent does not scroll horizontally.
Expected scrollLeft to change from 0, but remained 0.
This confirms the bug exists for horizontal scrolling.
```

**Analysis:** Pre elements with horizontal overflow and `data-lenis-prevent` do not scroll horizontally. This affects code blocks in documentation where users need to scroll through long code lines.

---

### 3. Nested Container Test
**Test:** `Bug Condition Exploration: Nested container with overflow auto and data-lenis-prevent should scroll independently`

**Result:** ❌ FAILED

**Counterexample:**
```
Nested container with data-lenis-prevent does not scroll.
Expected container scrollTop to change from 0, but remained 0.
```

**Analysis:** Nested scrollable containers with `overflow: auto` and `data-lenis-prevent` do not scroll independently from the page. The scroll event is blocked entirely.

---

### 4. Dynamically Added Dialog Test
**Test:** `Bug Condition Exploration: Dynamically added dialog with data-lenis-prevent should scroll immediately`

**Result:** ❌ FAILED

**Counterexample:**
```
Dynamically added dialog with data-lenis-prevent does not scroll immediately.
Expected scrollTop to change from 0, but remained 0.
This confirms timing is not the issue - the bug exists even for elements marked immediately.
```

**Analysis:** Elements added to the DOM after page load (via MutationObserver detection) also experience the bug. This confirms that timing/initialization order is NOT the root cause - the bug exists because Lenis has no mechanism to check for the `data-lenis-prevent` attribute.

---

### 5. Sidebar Navigation Test
**Test:** `Bug Condition: Sidebar with data-lenis-prevent should scroll natively`

**Result:** ❌ FAILED

**Counterexample:**
```
Sidebar with data-lenis-prevent does not scroll.
Expected scrollTop to change from 0, but remained 0.
```

**Analysis:** Aside elements (sidebars) with `data-lenis-prevent` do not scroll, creating dead zones in navigation components.

---

### 6. Property-Based Test (Generator)
**Test:** `Property-Based: Generate multiple test cases for bug condition`

**Result:** ✅ PASSED (Successfully found counterexamples)

**Counterexamples Generated:**
1. `aside with data-lenis-prevent-touch at depth 3, touch event` - scrollTop remained 0
2. `pre with data-lenis-prevent-wheel at depth 3, wheel event` - scrollTop remained 0
3. `div with data-lenis-prevent at depth 3, wheel event` - scrollTop remained 0
4. `pre with data-lenis-prevent at depth 3, touch event` - scrollTop remained 0
5. `dialog with data-lenis-prevent at depth 2, wheel event` - scrollTop remained 0
6. `aside with data-lenis-prevent at depth 3, touch event` - scrollTop remained 0
7. `pre with data-lenis-prevent at depth 3, wheel event` - scrollTop remained 0

**Analysis:** Property-based testing successfully generated diverse test cases across:
- Multiple element types (aside, pre, div, dialog)
- Different attribute variants (data-lenis-prevent, data-lenis-prevent-wheel, data-lenis-prevent-touch)
- Various nesting depths (2-3 levels)
- Different event types (wheel, touch)

All generated cases confirmed scroll is blocked on prevented elements.

---

## Root Cause Confirmation

The test results confirm our hypothesized root cause:

1. **Missing Lenis Configuration**: The Lenis instance in `LenisProvider.tsx` does not have a `prevent` callback configured in its constructor options.

2. **Attribute Ignored**: The `markScrollable()` function correctly applies `data-lenis-prevent="true"` to elements, but Lenis has no way to check for this attribute without a `prevent` callback.

3. **Default Lenis Behavior**: Without the `prevent` callback, Lenis applies smooth scroll to ALL scroll events on its wrapper element, actively blocking native scroll on marked elements instead of exempting them.

4. **Not a Timing Issue**: The dynamically added dialog test confirms that timing is not the problem. Even elements marked immediately after being added to the DOM experience the scroll blocking behavior.

## Next Steps

These test results provide strong evidence that:
1. The bug exists as described in the requirements
2. The root cause analysis in the design document is correct
3. Implementing the `prevent` callback in the Lenis constructor (Task 3.1) should fix all observed failures

When the fix is implemented, these SAME tests should pass, confirming that:
- scrollTop and scrollLeft values change in response to scroll events
- Native scroll works correctly on all elements with `data-lenis-prevent` attributes
- The fix works across all element types, attribute variants, and nesting depths

## Test Validation Status

✅ **Task 1 Complete**: Bug condition exploration test written, executed on unfixed code, and counterexamples documented.

These tests encode the expected behavior (Property 1: Bug Condition) and will be re-run after implementing the fix to verify it works correctly.
