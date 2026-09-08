import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";

/**
 * Kept for bookmarks from the former billing dashboard. Subscription is the
 * canonical account surface until payment controls are production-ready.
 */
export default async function BillingPage() {
  const session = await auth();
  if (!session?.user?.id) redirect("/login?from=/dashboard/billing");
  redirect("/dashboard/subscription");
}
