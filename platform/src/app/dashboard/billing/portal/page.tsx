import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";

/** Redirects former portal bookmarks to the truthful subscription status page. */
export default async function BillingPortalPage() {
  const session = await auth();
  if (!session?.user?.id) redirect("/login?from=/dashboard/subscription");
  redirect("/dashboard/subscription");
}
