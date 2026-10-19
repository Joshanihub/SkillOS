import type { Metadata } from "next";
import { auth } from "@/lib/auth";
import { redirect } from "next/navigation";

export const metadata: Metadata = {
  title: "Admin — SkillOS Labs Inc",
  robots: { index: false, follow: false },
};

/**
 * Universal Server-Side Admin Guard
 * Runs in Node.js runtime with direct Prisma session validation.
 * Ensures any nested route under /admin requires an active authenticated session
 * and an administrative role matching the server-only allowlist.
 */
export default async function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await auth();

  if (!session) {
    redirect("/login?from=/admin");
  }

  if (session.user?.role !== "admin" && session.user?.role !== "platform_owner") {
    redirect("/dashboard");
  }

  return <>{children}</>;
}
