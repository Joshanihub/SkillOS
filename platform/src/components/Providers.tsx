"use client";

/**
 * Providers.tsx
 *
 * Root client provider tree:
 *   - SessionProvider (NextAuth) — wraps everything with auth context
 *   - ThemeProvider — dark/light mode with localStorage persistence
 *   - LenisProvider — smooth scroll via @studio-freight/lenis + GSAP
 */

import { SessionProvider } from "next-auth/react";
import type { Session } from "next-auth";
import { ThemeProvider } from "./ThemeProvider";
import { LenisProvider } from "./LenisProvider";
import { ToastContainer } from "./ui/ToastContainer";

interface ProvidersProps {
  children: React.ReactNode;
  session?: Session | null;
}

export function Providers({ children, session }: ProvidersProps) {
  return (
    <SessionProvider session={session}>
      <ThemeProvider>
        <LenisProvider>
          {children}
          <ToastContainer />
        </LenisProvider>
      </ThemeProvider>
    </SessionProvider>
  );
}
