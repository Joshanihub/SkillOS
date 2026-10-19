# Lenis Scroll Conflict Fix - Bugfix Design

## Overview

The bug manifests when users attempt to scroll over elements marked with `data-lenis-prevent="true"`. Instead of allowing native scrolling, these elements actively repel scroll events, creating scroll dead zones across modals, sidebars, code blocks, and dashboard components.

**Root Cause**: The LenisProvider automatically marks scrollable elements with `data-lenis-prevent="true"` via the `markScrollable()` function, but the Lenis instance is initialized without a `prevent` callback configuration. Without this callback, Lenis doesn't recognize the attribute and continues to intercept scroll events on these elements instead of allowing them to scroll natively.

**Fix Strategy**: Configure the Lenis constructor with a `prevent` callback that checks for the `data-lenis-prevent` attribute (and its variants). This is a minimal, surgical fix that leverages Lenis's built-in API to respect the attributes already being applied by the existing auto-detection logic.

## Glossary

- **Bug_Condition (C)**: The condition that triggers the bug - when users scroll with cursor positioned over elements marked with `data-lenis-prevent="true"` on marketing pages
- **Property (P)**: The desired behavior - elements with `data-lenis-prevent` should allow native browser scrolling without smooth scroll animation
- **Preservation**: All existing behavior must remain unchanged: route isolation, auto-detection of scrollable containers, MutationObserver, GSAP integration
- **LenisProvider**: React component in `platform/src/components/LenisProvider.tsx` that manages Lenis lifecycle and scrollable element detection
- **markScrollable()**: Function within LenisProvider that automatically applies `data-lenis-prevent="true"` to detected scrollable elements
- **prevent callback**: Lenis configuration option that accepts a function to determine whether an element should be excluded from smooth scroll control

## Bug Details

### Bug Condition

The bug manifests when a user attempts to scroll with their cursor positioned over an element that has been marked with `data-lenis-prevent="true"` on marketing pages where Lenis is active. The `markScrollable()` function in LenisProvider correctly identifies and marks scrollable elements (overflow containers, PRE, TEXTAREA, role="dialog", etc.), but the Lenis instance lacks the configuration to respect these attributes.

**Formal Specification:**
```
FUNCTION isBugCondition(input)
  INPUT: input of type ScrollEvent (wheel or touch)
  OUTPUT: boolean
  
  RETURN input.target HAS_ATTRIBUTE "data-lenis-prevent"
         AND currentRoute IS_NOT appRoute  // Lenis is active on marketing pages
         AND lenisInstance.config.prevent IS undefined
         AND scrollEventIsBlocked(input)
END FUNCTION
```

### Examples

- **Modal Dialog**: User opens a modal with scrollable content. Modal is correctly marked with `data-lenis-prevent="true"` by the MutationObserver. User hovers cursor over modal and attempts to scroll. **Expected**: Modal content scrolls natively. **Actual**: Scroll is repelled, no movement occurs.

- **Code Block in Documentation**: A `<pre>` element containing code is automatically marked with `data-lenis-prevent="true"` by `markScrollable()`. User attempts to scroll horizontally through long code lines. **Expected**: Code block scrolls natively. **Actual**: Scroll is blocked, creating a dead zone.

- **Sidebar Navigation**: A sidebar with `overflow-y: auto` is detected and marked on wheel event capture. User scrolls within the sidebar. **Expected**: Sidebar scrolls independently from main page. **Actual**: Scroll attempts are rejected.

- **Edge Case - Dynamically Added Dialog**: A dialog is added to the DOM after initial page load. MutationObserver detects it and applies `data-lenis-prevent="true"`. **Expected**: Dialog should scroll natively immediately after being marked. **Actual**: Scroll is blocked because Lenis has no prevent callback to check the attribute.

## Expected Behavior

### Preservation Requirements

**Unchanged Behaviors:**
- Smooth scroll animation via Lenis must continue to work on marketing pages for elements WITHOUT `data-lenis-prevent`
- Native scrolling on app routes (/dashboard, /admin, /studio, /connect-ide) must remain unaffected - no Lenis instance should be created
- Auto-detection logic in `markScrollable()` must continue to mark elements with `data-lenis-prevent` based on overflow, element type, and role
- MutationObserver must continue to automatically mark dynamically added dialogs, modals, sidebars, and tables
- GSAP ScrollTrigger synchronization must remain functional
- Route change behavior (scroll reset, Lenis reinitialization) must remain unchanged

**Scope:**
All inputs and behaviors that do NOT involve scrolling over elements with `data-lenis-prevent` should be completely unaffected by this fix. This includes:
- Mouse clicks, keyboard navigation, and other non-scroll interactions
- Scrolling on the main page body (without `data-lenis-prevent`)
- All app route interactions (where Lenis never initializes)
- GSAP animation timing and scroll synchronization
- Route transitions and scroll position resets

## Hypothesized Root Cause

Based on the bug description and code analysis, the root cause is:

1. **Missing Lenis Configuration**: The Lenis constructor in LenisProvider.tsx (line 131-136) does not include a `prevent` callback option. According to [Lenis documentation](https://github.com/darkroomengineering/lenis), the `prevent` option accepts a callback function that determines whether smooth scroll should be disabled for a given element.

2. **Attribute Marking Without Respect**: The `markScrollable()` function correctly applies `data-lenis-prevent="true"` to scrollable elements, but without the `prevent` callback, Lenis has no way to check for this attribute and honor it.

3. **Default Behavior**: When no `prevent` callback is configured, Lenis applies smooth scroll to all scroll events on its wrapper element, effectively blocking native scroll on marked elements instead of exempting them.

4. **Timing Not an Issue**: The bug is not caused by timing (elements being marked too late). Even elements marked during initial DOM scan experience the same scroll blocking because Lenis never checks the attribute.

## Correctness Properties

Property 1: Bug Condition - Native Scroll on Prevented Elements

_For any_ scroll event (wheel or touch) where the event target or any ancestor in the event path has the `data-lenis-prevent` attribute, the fixed Lenis configuration SHALL exclude that scroll event from smooth scroll processing, allowing native browser scrolling behavior.

**Validates: Requirements 2.1, 2.2, 2.3, 2.4**

Property 2: Preservation - Smooth Scroll on Non-Prevented Elements

_For any_ scroll event where the event target and all ancestors in the event path do NOT have the `data-lenis-prevent` attribute, the fixed code SHALL produce exactly the same smooth scroll behavior as the original code, preserving Lenis's smooth scroll animation on marketing pages.

**Validates: Requirements 3.1, 3.5, 3.6**

## Fix Implementation

### Changes Required

Assuming our root cause analysis is correct:

**File**: `platform/src/components/LenisProvider.tsx`

**Function**: Lenis constructor call (lines 131-136)

**Specific Changes**:

1. **Add prevent callback to Lenis constructor**: Add a `prevent` option that accepts a callback function checking for `data-lenis-prevent` attribute

2. **Check event path, not just target**: The callback must traverse the event path (using `composedPath()` or checking ancestors) because scroll events may originate from child elements within a prevented container

3. **Handle all prevent variants**: Check for all Lenis prevent attribute variants:
   - `data-lenis-prevent` (blocks all scroll events)
   - `data-lenis-prevent-wheel` (blocks wheel events only)
   - `data-lenis-prevent-touch` (blocks touch events only)

4. **Implementation**:
```typescript
const lenis = new Lenis({
  duration: 1.2,
  easing: (t: number) => Math.min(1, 1.001 - Math.pow(2, -10 * t)),
  smoothWheel: true,
  touchMultiplier: 2,
  prevent: (node) => {
    // Check if the node or any parent has data-lenis-prevent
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

5. **No other changes required**: The existing `markScrollable()` function, MutationObserver, event listeners, and GSAP integration remain completely unchanged

## Testing Strategy

### Validation Approach

The testing strategy follows a two-phase approach: first, surface counterexamples that demonstrate the bug on unfixed code (exploratory testing), then verify the fix works correctly and preserves existing behavior (fix checking and preservation checking).

### Exploratory Bug Condition Checking

**Goal**: Surface counterexamples that demonstrate the bug BEFORE implementing the fix. Confirm that elements with `data-lenis-prevent` actively block scrolling instead of allowing native scroll. If we cannot reproduce the bug in tests, we need to re-examine our understanding.

**Test Plan**: Write tests that programmatically add elements with `data-lenis-prevent`, simulate scroll events over them, and assert that native scroll occurs. Run these tests on the UNFIXED code to observe failures and confirm the root cause.

**Test Cases**:
1. **Modal Dialog Scroll Test**: Create a modal with `data-lenis-prevent="true"` containing scrollable content. Simulate wheel event over the modal. Assert that the modal's scrollTop changes. (will fail on unfixed code - scrollTop remains 0)

2. **Code Block Scroll Test**: Create a `<pre>` element with horizontal overflow, marked with `data-lenis-prevent`. Simulate horizontal wheel event. Assert that scrollLeft changes. (will fail on unfixed code)

3. **Nested Container Test**: Create a div with `overflow: auto` and `data-lenis-prevent`, nested within page content. Simulate wheel event. Assert native scroll occurs on the container, not the page. (will fail on unfixed code)

4. **Dynamically Added Element Test**: Start with page loaded, then add a dialog with `data-lenis-prevent` via JavaScript. Simulate scroll event immediately after adding. Assert native scroll works. (will fail on unfixed code even if timing is correct)

**Expected Counterexamples**:
- Scroll events over prevented elements do not change scrollTop/scrollLeft values
- Page-level smooth scroll continues to occur even when cursor is over prevented elements
- Possible causes: no prevent callback configured, Lenis intercepts all scroll events by default

### Fix Checking

**Goal**: Verify that for all inputs where the bug condition holds (scroll events over elements with `data-lenis-prevent`), the fixed function produces the expected behavior (native scroll).

**Pseudocode:**
```
FOR ALL scrollEvent WHERE isBugCondition(scrollEvent) DO
  result := handleScroll_fixed(scrollEvent)
  ASSERT expectedBehavior(result)  // Native scroll occurs, scrollTop/scrollLeft changes
END FOR
```

**Property-Based Test Implementation**:
```typescript
// Generate random combinations of:
// - Element types (div, pre, dialog, aside)
// - Prevent attribute variants (data-lenis-prevent, -wheel, -touch)
// - Scroll event types (wheel, touch)
// - Nesting depths (direct child of body, nested 3 levels deep, etc.)

FOR EACH combination:
  1. Create element with attributes
  2. Mark with appropriate data-lenis-prevent variant
  3. Simulate corresponding scroll event type
  4. Assert native scroll occurs (scrollTop or scrollLeft changes)
  5. Assert Lenis smooth scroll did NOT intercept the event
```

### Preservation Checking

**Goal**: Verify that for all inputs where the bug condition does NOT hold (scroll events on elements without `data-lenis-prevent`), the fixed function produces the same result as the original function (smooth scroll via Lenis).

**Pseudocode:**
```
FOR ALL scrollEvent WHERE NOT isBugCondition(scrollEvent) DO
  ASSERT handleScroll_original(scrollEvent) = handleScroll_fixed(scrollEvent)
END FOR
```

**Testing Approach**: Property-based testing is recommended for preservation checking because:
- It generates many test cases automatically across the input domain
- It catches edge cases that manual unit tests might miss (e.g., elements with certain CSS properties, deeply nested structures)
- It provides strong guarantees that behavior is unchanged for all non-buggy inputs

**Test Plan**: First, observe and document the smooth scroll behavior on UNFIXED code for various page elements without `data-lenis-prevent`. Then write property-based tests that generate random elements and scroll scenarios, verifying smooth scroll continues to work identically after the fix.

**Test Cases**:

1. **Main Page Smooth Scroll Preservation**: Generate random scroll positions on the main page (body element). Verify Lenis smooth scroll animation occurs with the same duration, easing, and final position as unfixed code.

2. **GSAP ScrollTrigger Preservation**: Create test with GSAP ScrollTrigger animations. Verify scroll events still trigger ScrollTrigger.update(), and animation timings remain synchronized.

3. **Route Isolation Preservation**: Test that app routes (/dashboard, /admin, /studio, /connect-ide) continue to have NO Lenis instance created and use native scrolling.

4. **Auto-Detection Preservation**: Verify that the `markScrollable()` function continues to detect and mark elements with the same criteria (overflow properties, element types, roles).

5. **Event Listener Preservation**: Verify wheel, touchstart, and mouseover event listeners continue to fire and mark elements as before.

6. **MutationObserver Preservation**: Verify dynamically added elements are still detected and marked by the MutationObserver.

### Unit Tests

- Test prevent callback function in isolation: pass various HTMLElement nodes, verify correct boolean return
- Test prevent callback with element hierarchies: nested prevented elements, prevent at different depths
- Test attribute variant handling: data-lenis-prevent, data-lenis-prevent-wheel, data-lenis-prevent-touch
- Test edge case: node parameter is document.body or document.documentElement (should return false)

### Property-Based Tests

- **Bug Condition Coverage**: Generate random elements with `data-lenis-prevent` variants, random nesting depths, random scroll event types. Verify native scroll always occurs.

- **Preservation Coverage**: Generate random elements WITHOUT `data-lenis-prevent`, random scroll positions and velocities. Verify smooth scroll behavior matches original Lenis behavior (velocity decay, easing curve, final position).

- **Boundary Testing**: Generate elements at boundary conditions (scrollTop = 0, scrollTop = scrollHeight - clientHeight, scrollLeft boundaries). Verify behavior is correct and preserved.

### Integration Tests

- Test full page load on marketing route: scroll over various page elements, verify smooth scroll. Scroll over code blocks and modals, verify native scroll.

- Test route transition: navigate from marketing page (Lenis active) to dashboard (Lenis inactive), verify Lenis instance is destroyed and native scroll takes over.

- Test dynamic content addition: load page, dynamically inject modal with scrollable content, verify MutationObserver marks it, verify scrolling works natively immediately.

- Test GSAP ScrollTrigger integration: create page with scroll-driven animations, scroll to trigger animations, verify animations fire at correct scroll positions with both smooth scroll (page) and native scroll (prevented elements).
