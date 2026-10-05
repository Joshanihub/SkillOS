"use client";

import React from "react";
import { LenisProvider } from "./LenisProvider";

/**
 * MarketingScrollProvider.tsx
 *
 * Smooth-Scroll Route Isolation via Layout Groups:
 * Wraps public marketing surfaces (homepage, pricing, community, marketplace)
 * with Lenis + GSAP ScrollTrigger for smooth scroll animations, while ensuring
 * that the dashboard, admin, and desktop wrappers (Tauri / Electron) never load
 * or initialize Lenis.
 */
export function MarketingScrollProvider({ children }: { children: React.ReactNode }) {
  return <LenisProvider>{children}</LenisProvider>;
}
