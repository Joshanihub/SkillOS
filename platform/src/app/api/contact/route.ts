import { NextRequest, NextResponse } from "next/server";
import { sendSalesInquiryEmail } from "@/lib/email";

export const dynamic = "force-dynamic";

type ContactTopic = "enterprise" | "billing" | "general";

function parseContactRequest(body: unknown): { name: string; email: string; topic: ContactTopic; message: string } | null {
  if (!body || typeof body !== "object" || Array.isArray(body)) return null;
  const candidate = body as Record<string, unknown>;
  const name = typeof candidate.name === "string" ? candidate.name.trim() : "";
  const email = typeof candidate.email === "string" ? candidate.email.trim().toLowerCase() : "";
  const topic = candidate.topic;
  const message = typeof candidate.message === "string" ? candidate.message.trim() : "";
  if (!name || name.length > 120 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || message.length < 20 || message.length > 5_000) return null;
  if (topic !== "enterprise" && topic !== "billing" && topic !== "general") return null;
  return { name, email, topic, message };
}

/** Accepts an enquiry and reports the real Resend delivery state. */
export async function POST(request: NextRequest): Promise<NextResponse> {
  let input: ReturnType<typeof parseContactRequest>;
  try {
    input = parseContactRequest(await request.json());
  } catch {
    return NextResponse.json({ error: "Invalid JSON request.", code: "INVALID_REQUEST" }, { status: 400 });
  }
  if (!input) {
    return NextResponse.json({ error: "Enter your name, a valid email, a topic, and a message between 20 and 5,000 characters.", code: "INVALID_REQUEST" }, { status: 400 });
  }

  const delivery = await sendSalesInquiryEmail({ senderName: input.name, senderEmail: input.email, topic: input.topic, message: input.message });
  if (delivery.inbox === "unconfigured") {
    return NextResponse.json({ error: "Sales email is not configured yet. Please try again later.", code: "CONTACT_EMAIL_UNCONFIGURED" }, { status: 503 });
  }
  if (delivery.inbox === "failed") {
    return NextResponse.json({ error: "We could not deliver your message. Please try again shortly.", code: "CONTACT_EMAIL_FAILED" }, { status: 502 });
  }
  return NextResponse.json({ accepted: true }, { status: 202 });
}
