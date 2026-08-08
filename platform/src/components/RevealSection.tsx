"use client";

import { useEffect, useRef } from "react";

/**
 * RevealSection — wraps children in a scroll-triggered fade-up reveal.
 * Uses IntersectionObserver (no JS bundle cost, no layout shifts).
 * Respects prefers-reduced-motion: transition is instant for users who need it.
 */
export function RevealSection({ children }: { children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          el.classList.add("is-visible");
          observer.disconnect();
        }
      },
      { threshold: 0.1, rootMargin: "0px 0px -60px 0px" }
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return (
    <div ref={ref} className="reveal">
      {children}
    </div>
  );
}
