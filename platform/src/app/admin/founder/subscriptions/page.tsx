import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { FounderSubscriptions } from "./subscriptions-client";
import { FounderSubscriptionControls } from "./founder-subscription-controls";

export const dynamic = "force-dynamic";

export default async function FounderSubscriptionsPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  const session = await auth();
  if (!session?.user?.id || session.user.role !== "platform_owner") redirect("/dashboard");
  const params = await searchParams;
  return <>
    <FounderSubscriptionControls />
    <FounderSubscriptions initialQuery={params.q?.slice(0, 100) ?? ""} />
  </>;
}
