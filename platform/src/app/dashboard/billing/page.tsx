import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";

/**
 * Kept for bookmarks and Stripe redirect callbacks. Forwards any query parameters
 * (e.g. ?success=1, ?session_id=..., ?cancelled=1) directly to the canonical subscription surface.
 */
export default async function BillingPage(props: {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}) {
  const session = await auth();
  if (!session?.user?.id) redirect("/login?from=/dashboard/subscription");

  const params = props.searchParams ? await props.searchParams : {};
  const query = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (typeof v === "string") {
      query.set(k, v);
    } else if (Array.isArray(v) && v[0]) {
      query.set(k, v[0]);
    }
  }

  const qs = query.toString();
  redirect(`/dashboard/subscription${qs ? `?${qs}` : ""}`);
}
