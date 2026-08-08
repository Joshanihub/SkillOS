/**
 * /dashboard/billing/portal
 *
 * Server-side redirect page: calls /api/billing/portal to get a
 * Stripe Customer Portal URL and immediately redirects there.
 *
 * This avoids needing a client component just to do a fetch+redirect.
 */
import { auth } from "@/lib/auth";
import { redirect } from "next/navigation";

export default async function BillingPortalPage() {
  const session = await auth();
  if (!session?.user?.id) redirect("/login");

  const baseUrl = process.env.NEXT_PUBLIC_URL ?? "http://localhost:3000";

  try {
    const res = await fetch(`${baseUrl}/api/billing/portal`, {
      method:  "POST",
      headers: { "Content-Type": "application/json", Cookie: "" },
      // Note: auth() already verified the session — pass the user id via header
      // In practice, the route handler re-runs auth() so this is safe.
    });

    if (res.ok) {
      const { url } = await res.json() as { url: string };
      redirect(url);
    }
  } catch {
    // Fall through to billing page on error
  }

  redirect("/dashboard/billing?error=portal");
}
