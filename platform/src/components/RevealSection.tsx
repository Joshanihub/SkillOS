"use client";

/**
 * RevealSection.tsx — Robust IntersectionObserver-based reveal wrapper
 *
 * Wraps content and smoothly reveals it as it scrolls into viewport.
 * Uses native IntersectionObserver with hardware-accelerated CSS transitions,
 * eliminating GSAP ScrollTrigger / Lenis desync where content disappeared when scrolling.
 *
 * Guarantees:
 * - Content is permanently visible once revealed (never disappears on scroll).
 * - 1.5s safety fallback timer guarantees no content stays hidden.
 * - Respects prefers-reduced-motion instantly.
 */

import { useEffect, useRef, useState } from "react";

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
  duration = 0.7,
  className = "",
  style,
}: RevealSectionProps) {
  const ref = useRef<HTMLDivElement>(null);
  const [isVisible, setIsVisible] = useState(false);

  useEffect(() => {
    // If user prefers reduced motion, show immediately
    if (typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setIsVisible(true);
      return;
    }

    const el = ref.current;
    if (!el) return;

    // Safety fallback: ensure content is revealed after 1.5s regardless of scroll events
    const safetyTimer = setTimeout(() => {
      setIsVisible(true);
    }, 1500);

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setIsVisible(true);
          clearTimeout(safetyTimer);
          observer.disconnect();
        }
      },
      {
        rootMargin: "0px 0px 80px 0px", // Trigger 80px before entering viewport for seamless reveal
        threshold: 0.05,
      }
    );

    observer.observe(el);

    return () => {
      clearTimeout(safetyTimer);
      observer.disconnect();
    };
  }, []);

  // Compute transform based on variant
  const getTransform = () => {
    if (isVisible) return "none";
    switch (variant) {
      case "up": return "translate3d(0, 24px, 0)";
      case "left": return "translate3d(-24px, 0, 0)";
      case "right": return "translate3d(24px, 0, 0)";
      case "scale": return "scale(0.96)";
      default: return "translate3d(0, 24px, 0)";
    }
  };

  const transitionStyle: React.CSSProperties = {
    opacity: isVisible ? 1 : 0,
    transform: getTransform(),
    transition: `opacity ${duration}s cubic-bezier(0.16, 1, 0.3, 1) ${delay}s, transform ${duration}s cubic-bezier(0.16, 1, 0.3, 1) ${delay}s`,
    willChange: isVisible ? "auto" : "opacity, transform",
    ...style,
  };

  return (
    <div
      ref={ref}
      className={`reveal ${isVisible ? "reveal--visible" : ""} ${className}`.trim()}
      style={transitionStyle}
    >
      {children}
    </div>
  );
}
