# Bugfix Requirements Document

## Introduction

This document defines the requirements for fixing a scrolling conflict where elements with `data-lenis-prevent="true"` attribute appear to repel scrolling when users try to scroll with their cursor over these elements. The bug affects multiple elements across the project including modals, sidebars, dashboard shells, and navigation components.

**Context**: Lenis is a smooth scroll library that intercepts native browser scroll events to provide animated scrolling. The `data-lenis-prevent` attribute was originally designed to exclude specific elements from Lenis's smooth scroll control, allowing them to scroll natively. However, the current implementation creates a conflict where these elements actively repel scroll attempts instead of allowing natural scrolling behavior.

**Impact**: Users experience frustration when attempting to scroll on affected elements, as the scroll action is rejected rather than processed normally.

## Bug Analysis

### Current Behavior (Defect)

1.1 WHEN a user attempts to scroll with their cursor positioned over an element with `data-lenis-prevent="true"` THEN the system repels the scroll action, preventing any scrolling movement

1.2 WHEN a user hovers over modal dialogs, sidebars, code blocks, or dashboard components with `data-lenis-prevent` THEN the scroll wheel or touch scroll gestures are blocked instead of allowing native scrolling

1.3 WHEN Lenis processes scroll events on marketing pages THEN elements marked with `data-lenis-prevent` create a scroll dead zone where no scrolling occurs

1.4 WHEN the LenisProvider automatically marks scrollable elements in the `markScrollable()` function THEN it applies `data-lenis-prevent="true"` but the Lenis configuration does not properly respect this attribute

### Expected Behavior (Correct)

2.1 WHEN a user attempts to scroll with their cursor positioned over an element with `data-lenis-prevent="true"` THEN the system SHALL allow native browser scrolling without smooth scroll animation

2.2 WHEN a user hovers over modal dialogs, sidebars, code blocks, or dashboard components with `data-lenis-prevent` THEN scroll wheel and touch gestures SHALL work normally using native browser scrolling

2.3 WHEN Lenis processes scroll events on marketing pages THEN elements marked with `data-lenis-prevent` SHALL be excluded from smooth scroll control and handle scrolling natively

2.4 WHEN the LenisProvider marks scrollable elements THEN the Lenis instance SHALL be configured with a `prevent` callback that properly excludes elements with `data-lenis-prevent` from smooth scroll interception

### Unchanged Behavior (Regression Prevention)

3.1 WHEN users scroll on marketing pages without `data-lenis-prevent` elements THEN the system SHALL CONTINUE TO provide smooth scroll animation via Lenis

3.2 WHEN users navigate dashboard, admin, studio, or connect-ide routes THEN the system SHALL CONTINUE TO use native scrolling with no Lenis instance active

3.3 WHEN the LenisProvider detects scrollable containers (overflow: auto/scroll, PRE, TEXTAREA, role="dialog") THEN it SHALL CONTINUE TO automatically mark them with `data-lenis-prevent`

3.4 WHEN elements are dynamically added to the DOM via MutationObserver THEN the system SHALL CONTINUE TO automatically mark dialogs, modals, sidebars, and tables with `data-lenis-prevent`

3.5 WHEN users interact with GSAP ScrollTrigger animations on marketing pages THEN the system SHALL CONTINUE TO synchronize them with Lenis scroll updates

3.6 WHEN route changes occur THEN the system SHALL CONTINUE TO reset scroll position and reinitialize Lenis as appropriate
