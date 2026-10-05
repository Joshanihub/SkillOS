"use client";

/**
 * Providers.tsx
 *
 * Root client provider tree:
 *   - SessionProvider (NextAuth) — wraps everything with auth context
 *   - ThemeProvider — dark/light mode with localStorage persistence
 *   - ToastContainer — universal toast notifications
 *
 * Note on Smooth-Scroll Route Isolation:
 *   LenisProvider is isolated strictly to public marketing surfaces and is
 *   deliberately excluded from this root tree. This guarantees that /dashboard,
 *   /admin, /studio, and desktop wrappers (Tauri / Electron) retain 100% native
 *   scrolling with zero Lenis code or RAF loops running.
 */

import { SessionProvider } from "next-auth/react";
import type { Session } from "next-auth";
import { ThemeProvider } from "./ThemeProvider";
import { ToastContainer } from "./ui/ToastContainer";

interface ProvidersProps {
  children: React.ReactNode;
  session?: Session | null;
}

export function Providers({ children, session }: ProvidersProps) {
  return (
    <SessionProvider session={session}>
      <ThemeProvider>
        {children}
        <ToastContainer />
      </ThemeProvider>
    </SessionProvider>
  );
}
