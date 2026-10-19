import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { isPersistedPlatformOwner } from "@/lib/platform-authorization";
import { AdminCapabilityControls } from "./admin-capability-controls";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Operational Admin Permissions — SkillOS",
  robots: { index: false, follow: false },
};

export default async function AdminCapabilitiesPage() {
  const session = await auth();
  if (!session?.user?.id || session.user.role !== "platform_owner" || !(await isPersistedPlatformOwner(session.user.id))) redirect("/dashboard");

  return <section className="container" style={{ paddingBlock: "var(--space-8)" }}>
    <h1>Operational administrator permissions</h1>
    <p>Assign only the platform operations each active administrator needs. These grants do not change ownership, customer plans, or billing.</p>
    <AdminCapabilityControls />
  </section>;
}
