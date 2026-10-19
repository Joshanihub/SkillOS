import { NextResponse } from "next/server";

/** Billing subscriptions are provider-owned; use /api/founder/subscriptions for audited access grants. */
export async function POST(): Promise<NextResponse> {
  return NextResponse.json({
    error: "Direct subscription plan edits are disabled. Create a time-bounded access override through the Founder Console; this does not record payment or change billing.",
    code: "BILLING_STATE_IMMUTABLE_HERE",
  }, { status: 410 });
}
