import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { isConfiguredAdmin } from "@/lib/admin-access";
import { ledgerEventBroker, type LedgerStreamEvent } from "@/lib/agent-passport/ledger-stream";

export const dynamic = "force-dynamic";

/**
 * GET /api/agent-passport/ledger/stream
 *
 * Real-time Server-Sent Events (SSE) stream for SIEM ingestors and enterprise audit pipelines.
 * Emits live cryptographic events with chaining cumulative SHA-256 digests.
 */
export async function GET(req: NextRequest) {
  const session = await auth();
  const isAdmin = isConfiguredAdmin({
    email: session?.user?.email,
    githubHandle: (session?.user as any)?.githubUsername,
  });

  if (!isAdmin) {
    return NextResponse.json({ error: "Unauthorized: Administrator credentials required for audit stream." }, { status: 403 });
  }

  const responseStream = new ReadableStream({
    start(controller) {
      const encoder = new TextEncoder();

      // Initial connection ping
      const initialEvent = ledgerEventBroker.publish("CHUNK_COMMITTED", { message: "Stream connected" });
      controller.enqueue(encoder.encode(`data: ${JSON.stringify(initialEvent)}\n\n`));

      const listener = (event: LedgerStreamEvent) => {
        try {
          controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`));
        } catch {
          ledgerEventBroker.off("event", listener);
        }
      };

      ledgerEventBroker.on("event", listener);

      req.signal.addEventListener("abort", () => {
        ledgerEventBroker.off("event", listener);
        controller.close();
      });
    },
  });

  return new NextResponse(responseStream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
    },
  });
}
