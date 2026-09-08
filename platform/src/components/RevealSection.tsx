"use client";

/**
 * RevealSection.tsx — GSAP scroll-triggered reveal wrapper
 *
 * Wraps children and animates them into view as they enter the viewport.
 * Supports four animation variants:
 *   - "up"    (default) — fade + translateY
 *   - "left"  — fade + translateX from left
 *   - "right" — fade + translateX from right
 *   - "scale" — fade + scale from 0.92
 *
 * Uses GSAP ScrollTrigger (registered globally in LenisProvider).
 * Automatically applies correct CSS class for motion-reduction fallback.
 *
 * Usage:
 *   <RevealSection> <YourContent /> </RevealSection>
 *   <RevealSection variant="left" delay={0.2}> ... </RevealSection>
 */

import { useEffect, useRef } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";

gsap.registerPlugin(ScrollTrigger);

interface RevealSectionProps {
  children: React.ReactNode;
  variant?: "up" | "left" | "right" | "scale";
  delay?: number;
  duration?: number;
  className?: string;
  style?: React.CSSProperties;
  stagger?: boolean;
}

export function RevealSection({
  children,
  variant = "up",
  delay = 0,
  duration = 0.9,
  className = "",
  style,
  stagger = false,
}: RevealSectionProps) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    // Determine initial transform based on variant
    const fromVars: gsap.TweenVars = {
      opacity: 0,
      duration,
      delay,
      ease: "power4.out",
    };

    switch (variant) {
      case "up":    fromVars.y = 48; break;
      case "left":  fromVars.x = -48; break;
      case "right": fromVars.x = 48; break;
      case "scale": fromVars.scale = 0.9; break;
    }

    const targets: HTMLElement[] = stagger ? Array.from(el.children) as HTMLElement[] : [el];
    // GSAP writes these properties inline while a reveal is running. Preserve
    // the caller's original styles so React Strict Mode cleanup cannot strand
    // a section at the animation's invisible starting state.
    const originalInlineStyles = targets.map((target) => ({
      target,
      opacity: target.style.opacity,
      transform: target.style.transform,
    }));

    let anim: gsap.core.Tween | undefined;
    const trigger = ScrollTrigger.create({
      trigger: el,
      start: "top 85%",
      once: true,
      onEnter: () => {
        anim = gsap.from(targets, {
          ...fromVars,
          stagger: stagger ? 0.1 : 0,
        });
      },
    });

    return () => {
      trigger.kill();
      anim?.kill();
      originalInlineStyles.forEach(({ target, opacity, transform }) => {
        target.style.opacity = opacity;
        target.style.transform = transform;
      });
    };
  }, [variant, delay, duration, stagger]);

  // CSS class for prefers-reduced-motion fallback
  const cssClass = `reveal${
    variant === "left"  ? " reveal--left"  :
    variant === "right" ? " reveal--right" :
    variant === "scale" ? " reveal--scale" : ""
  }`;

  return (
    <div
      ref={ref}
      className={`${cssClass} ${className}`.trim()}
      style={style}
    >
      {children}
    </div>
  );
}
