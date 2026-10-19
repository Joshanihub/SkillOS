import { NextResponse } from "next/server";

/** The former handler changed Subscription.status instead of an account status field. */
export async function POST(): Promise<NextResponse> {
  return NextResponse.json({
    error: "Account suspension is unavailable until a dedicated account-status field and recovery flow are implemented. Subscription records are left unchanged.",
    code: "ACCOUNT_SUSPENSION_UNAVAILABLE",
  }, { status: 410 });
}
