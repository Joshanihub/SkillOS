"use client";

/**
 * LenisProvider.tsx
 *
 * Boundary Strategy (Smooth-Scroll Isolation):
 * - Marketing/public pages: Lenis + GSAP ScrollTrigger are active for premium
 *   scroll-driven animations.
 * - /dashboard, /admin, /studio, and /connect-ide: Lenis instance is NEVER created.
 *   Native scroll behaviour is preserved in full — no RAF loops running in the background.
 *
 * Decision to Revisit as the System Grows:
 * Smooth-Scroll Route Isolation via Layout Groups: Currently, Lenis isolation
 * relies on runtime pathname checks in LenisProvider.tsx. When transitioning to a
 * desktop wrapper (Tauri or Electron), move LenisProvider out of the root Providers.tsx
 * and place it strictly inside a public (marketing) route group layout, guaranteeing
 * that the dashboard and admin shells never load Lenis code at all.
 */

import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import Lenis from "@studio-freight/lenis";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";

gsap.registerPlugin(ScrollTrigger);

/** Routes where Lenis should be completely silent to preserve native app/IDE scrolling. */
function isAppRoute(pathname: string): boolean {
  return (
    pathname.startsWith("/dashboard") ||
    pathname.startsWith("/admin") ||
    pathname.startsWith("/studio") ||
    pathname.startsWith("/connect-ide")
  );
}

export function LenisProvider({ children }: { children: React.ReactNode }) {
  const lenisRef = useRef<Lenis | null>(null);
  const pathname = usePathname();
  const appRoute = isAppRoute(pathname);

  // Reset scroll position on route change
  useEffect(() => {
    window.scrollTo(0, 0);
    if (lenisRef.current) {
      lenisRef.current.scrollTo(0, { immediate: true });
    }
  }, [pathname]);

  // Capture-phase wheel/touch tagging: auto-mark scrollable sub-containers so
  // they don't fight Lenis on marketing pages. Not needed on app routes.
  useEffect(() => {
    if (appRoute) return;

    function markScrollable(el: HTMLElement): boolean {
      if (!el || el === document.body || el === document.documentElement) return false;
      if (el.hasAttribute("data-lenis-prevent")) return true;

      const style = window.getComputedStyle(el);
      const ovY = style.overflowY;
      const ovX = style.overflowX;

      const isScrollY = (ovY === "auto" || ovY === "scroll") && el.scrollHeight > el.clientHeight;
      const isScrollX = (ovX === "auto" || ovX === "scroll") && el.scrollWidth > el.clientWidth;

      // Mark as prevented only if element is ACTUALLY scrollable OR is textarea/dialog
      if (isScrollY || isScrollX || el.tagName === "TEXTAREA" || el.getAttribute("role") === "dialog") {
        el.setAttribute("data-lenis-prevent", "true");
        return true;
      }
      return false;
    }

    const onCaptureWheel = (e: WheelEvent) => {
      const path = (e.composedPath ? e.composedPath() : []) as HTMLElement[];
      for (const node of path) {
        if (!(node instanceof HTMLElement)) continue;
        if (node === document.body || node === document.documentElement) break;
        if (markScrollable(node)) break;
      }
    };

    const onCaptureTouch = (e: TouchEvent) => {
      const path = (e.composedPath ? e.composedPath() : []) as HTMLElement[];
      for (const node of path) {
        if (!(node instanceof HTMLElement)) continue;
        if (node === document.body || node === document.documentElement) break;
        if (markScrollable(node)) break;
      }
    };

    window.addEventListener("wheel", onCaptureWheel, { capture: true, passive: true });
    window.addEventListener("touchstart", onCaptureTouch, { capture: true, passive: true });
    window.addEventListener("mouseover", onCaptureWheel as unknown as EventListener, { capture: true, passive: true });

    const scanDom = () => {
      // Only mark TEXTAREA and [role="dialog"] by default (always need native scroll)
      document.querySelectorAll<HTMLElement>(
        'textarea, [role="dialog"]'
      ).forEach((el) => el.setAttribute("data-lenis-prevent", "true"));
      
      // For other elements, check if they're actually scrollable using markScrollable()
      document.querySelectorAll<HTMLElement>(
        '[class*="sidebar"], [class*="Sidebar"], [class*="tableWrap"], [class*="TableWrap"], [class*="tableContainer"], [class*="TableContainer"], [class*="chatMessages"], [class*="reviewSidebar"], [class*="scrollContainer"], [class*="scrollable"], [class*="panelContent"], [class*="sdsContent"]'
      ).forEach((el) => markScrollable(el));
    };

    scanDom();
    const timer = setTimeout(scanDom, 300);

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

    observer.observe(document.body, { childList: true, subtree: true });

    return () => {
      window.removeEventListener("wheel", onCaptureWheel, { capture: true });
      window.removeEventListener("touchstart", onCaptureTouch, { capture: true });
      window.removeEventListener("mouseover", onCaptureWheel as unknown as EventListener, { capture: true });
      clearTimeout(timer);
      observer.disconnect();
    };
  }, [pathname, appRoute]);

  // Lenis + GSAP RAF loop — only on marketing routes
  useEffect(() => {
    // On app routes (dashboard, admin, studio, connect-ide) skip Lenis entirely — native scroll is preferable.
    if (appRoute) {
      if (lenisRef.current) {
        lenisRef.current.destroy();
        lenisRef.current = null;
      }
      return;
    }

    const lenis = new Lenis({
      duration: 1.2,
      easing: (t: number) => Math.min(1, 1.001 - Math.pow(2, -10 * t)),
      smoothWheel: true,
      touchMultiplier: 2,
    });

    lenisRef.current = lenis;

    lenis.on("scroll", ScrollTrigger.update);

    const gsapTick = gsap.ticker.add((time) => {
      lenis.raf(time * 1000);
    });

    gsap.ticker.lagSmoothing(0);

    return () => {
      gsap.ticker.remove(gsapTick);
      lenis.destroy();
      lenisRef.current = null;
    };
  }, [appRoute]);

  return <>{children}</>;
}