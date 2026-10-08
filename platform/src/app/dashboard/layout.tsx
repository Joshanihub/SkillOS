import type { Metadata } from "next";
import { auth } from "@/lib/auth";
import { redirect } from "next/navigation";
import { DashboardShell } from "@/components/DashboardShell";
import { BuddyProvider } from "@/components/buddy/BuddyContext";

export const metadata: Metadata = {
  title: "Dashboard — SkillOS Labs Inc",
  robots: { index: false, follow: false },
};

/**
 * Universal Dashboard Auth Guard
 *
 * Defense-in-depth layer that runs in Node.js runtime. The proxy.ts
 * provides a lightweight cookie-presence check at the edge; this layout
 * provides the authoritative session validation via Prisma for every
 * nested route under /dashboard.
 *
 * Individual pages still call auth() themselves to load user-specific
 * data, but this guard ensures no child page is ever rendered without
 * a valid session — even if a new page is added without its own check.
 */

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await auth();

  if (!session?.user?.id) {
    redirect("/login?from=/dashboard");
  }

  const user = {
    id: session.user.id,
    name: session.user.name,
    email: session.user.email,
    image: session.user.image,
    role: session.user.role,
    plan: session.user.plan ?? "free",
  };

  return (
    <BuddyProvider>
      <DashboardShell user={user}>{children}</DashboardShell>
    </BuddyProvider>
  );
}
