"use client";

/**
 * Providers.tsx
 *
 * Root client provider tree:
 *   - SessionProvider (NextAuth) — wraps everything with auth context
 *   - ThemeProvider — dark/light mode with localStorage persistence
 *   - UpdatesProvider — unified update counts for navigation badges
 *   - RealtimeUpdateProvider — real-time update notifications for authenticated users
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
import { RealtimeUpdateProvider } from "./RealtimeUpdateProvider";
import { UpdatesProvider } from "@/lib/updates-context";

interface ProvidersProps {
  children: React.ReactNode;
  session?: Session | null;
}

export function Providers({ children, session }: ProvidersProps) {
  return (
    <SessionProvider session={session}>
      <ThemeProvider>
        <UpdatesProvider>
          {session?.user ? (
            <RealtimeUpdateProvider>
              {children}
            </RealtimeUpdateProvider>
          ) : (
            children
          )}
        </UpdatesProvider>
        <ToastContainer />
      </ThemeProvider>
    </SessionProvider>
  );
}
