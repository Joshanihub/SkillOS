import { NextResponse } from "next/server";

/** Subscription lifecycle is synchronized only from verified billing-provider events. */
export async function POST(): Promise<NextResponse> {
  return NextResponse.json({
    error: "Manual subscription lifecycle edits are disabled. Use provider billing flows for renewals or an audited Founder Console access grant for temporary access.",
    code: "BILLING_STATE_IMMUTABLE_HERE",
  }, { status: 410 });
}
