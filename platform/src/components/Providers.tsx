"use client";

/**
 * Providers.tsx
 *
 * Root client provider tree:
 *   - SessionProvider (NextAuth) — wraps everything with auth context
 *   - QueryClientProvider (TanStack Query) — centralized data fetching and caching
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
import { QueryClientProvider } from "@tanstack/react-query";
import { ReactQueryDevtools } from "@tanstack/react-query-devtools";
import { ThemeProvider } from "./ThemeProvider";
import { ToastContainer } from "./ui/ToastContainer";
import { RealtimeUpdateProvider } from "./RealtimeUpdateProvider";
import { UpdatesProvider } from "@/lib/updates-context";
import { DEFAULT_UPDATES_POLL_INTERVAL_MS } from "@/lib/updates-query-policy";
import { queryClient } from "@/lib/query-client";
import { AssistantSignalProvider } from "./AssistantSignalContext";

interface ProvidersProps {
  children: React.ReactNode;
  session?: Session | null;
}

export function Providers({ children, session }: ProvidersProps) {
  return (
    <SessionProvider session={session}>
      <QueryClientProvider client={queryClient}>
        <ThemeProvider>
          {/* AssistantSignalProvider wraps the whole tree so HeroAssistantDock
              and DualAssistantInterface share state without DOM coupling. */}
          <AssistantSignalProvider>
            <UpdatesProvider pollInterval={DEFAULT_UPDATES_POLL_INTERVAL_MS}>
              {children}
            </UpdatesProvider>
            <ToastContainer />
          </AssistantSignalProvider>
        </ThemeProvider>
        {/* React Query DevTools - only rendered in development */}
        {process.env.NODE_ENV === 'development' && <ReactQueryDevtools initialIsOpen={false} />}
      </QueryClientProvider>
    </SessionProvider>
  );
}
