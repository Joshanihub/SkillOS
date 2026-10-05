"use client";

/**
 * LenisProvider.tsx
 *
 * Initialises @studio-freight/lenis for buttery smooth scroll.
 * Also registers GSAP's ScrollTrigger plugin and syncs it to Lenis's RAF loop.
 *
 * Usage: wrap <LenisProvider> around your page content in Providers.tsx.
 */

import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import Lenis from "@studio-freight/lenis";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";

gsap.registerPlugin(ScrollTrigger);

export function LenisProvider({ children }: { children: React.ReactNode }) {
  const lenisRef = useRef<Lenis | null>(null);
  const pathname = usePathname();

  useEffect(() => {
    // Whenever route changes, reset scroll to top to prevent landing at previous scroll offset or footer
    window.scrollTo(0, 0);
    if (lenisRef.current) {
      lenisRef.current.scrollTo(0, { immediate: true });
    }
  }, [pathname]);

  // 1. Mark body on application / dashboard / admin routes so Lenis passes through 100% natively
  useEffect(() => {
    const isAppRoute = pathname.startsWith("/dashboard") || pathname.startsWith("/admin");
    if (isAppRoute) {
      document.body.setAttribute("data-lenis-prevent", "true");
    } else {
      document.body.removeAttribute("data-lenis-prevent");
    }
  }, [pathname]);

  // 2. Global capture-phase detection: ensure ANY inner scrollable container (sidebar, modal, pre, table)
  // scrolls naturally on mouse-wheel hover without requiring manual clicking to focus or drag.
  useEffect(() => {
    function markScrollable(el: HTMLElement): boolean {
      if (!el || el === document.body || el === document.documentElement) return false;
      if (el.hasAttribute("data-lenis-prevent")) return true;

      const style = window.getComputedStyle(el);
      const ovY = style.overflowY;
      const ovX = style.overflowX;

      const isScrollY = (ovY === "auto" || ovY === "scroll") && el.scrollHeight > el.clientHeight;
      const isScrollX = (ovX === "auto" || ovX === "scroll") && el.scrollWidth > el.clientWidth;

      if (
        isScrollY ||
        isScrollX ||
        el.tagName === "PRE" ||
        el.tagName === "TEXTAREA" ||
        el.getAttribute("role") === "dialog"
      ) {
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

    // Proactively stamp common scrollable containers
    const scanDom = () => {
      const scrollContainers = document.querySelectorAll<HTMLElement>(
        'aside, pre, textarea, [role="dialog"], [class*="sidebar"], [class*="Sidebar"], [class*="tableWrap"], [class*="TableWrap"], [class*="chatMessages"], [class*="reviewSidebar"], [class*="scrollContainer"], [class*="scrollable"]'
      );
      scrollContainers.forEach((el) => {
        el.setAttribute("data-lenis-prevent", "true");
      });
    };

    scanDom();
    const timer = setTimeout(scanDom, 400);

    // Observe dynamic modal mounts
    const observer = new MutationObserver((mutations) => {
      for (const m of mutations) {
        m.addedNodes.forEach((node) => {
          if (node instanceof HTMLElement) {
            if (
              node.getAttribute?.("role") === "dialog" ||
              node.classList?.value?.includes("modal") ||
              node.classList?.value?.includes("sidebar") ||
              node.tagName === "PRE"
            ) {
              node.setAttribute("data-lenis-prevent", "true");
            }
          }
        });
      }
    });

    observer.observe(document.body, { childList: true, subtree: true });

    return () => {
      window.removeEventListener("wheel", onCaptureWheel, { capture: true });
      window.removeEventListener("touchstart", onCaptureTouch, { capture: true });
      clearTimeout(timer);
      observer.disconnect();
    };
  }, [pathname]);

  useEffect(() => {
    const lenis = new Lenis({
      duration: 1.2,
      easing: (t: number) => Math.min(1, 1.001 - Math.pow(2, -10 * t)),
      smoothWheel: true,
      touchMultiplier: 2,
    });

    lenisRef.current = lenis;

    // Sync GSAP ScrollTrigger with Lenis
    lenis.on("scroll", ScrollTrigger.update);

    const gsapTick = gsap.ticker.add((time) => {
      lenis.raf(time * 1000);
    });

    gsap.ticker.lagSmoothing(0);

    return () => {
      gsap.ticker.remove(gsapTick);
      lenis.destroy();
    };
  }, []);

  return <>{children}</>;
}
