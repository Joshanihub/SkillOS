"use client";

/**
 * Client-side providers wrapper.
 * SessionProvider and ThemeProvider are client components;
 * they cannot live directly in the Server Component root layout.
 */
import { SessionProvider } from "next-auth/react";
import { ThemeProvider } from "@/components/ThemeProvider";
import type { Session } from "next-auth";

export function Providers({
  session,
  children,
}: {
  session: Session | null;
  children: React.ReactNode;
}) {
  return (
    <SessionProvider session={session}>
      <ThemeProvider>{children}</ThemeProvider>
    </SessionProvider>
  );
}
