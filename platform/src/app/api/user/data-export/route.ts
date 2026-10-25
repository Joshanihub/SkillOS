import { auth } from "@/lib/auth";
import { buildAccountDataExport } from "@/lib/account-data-export";
import { classifyError, createErrorResponse, logServerError } from "@/lib/api-response";

export const dynamic = "force-dynamic";

async function resolveDataExportSession() {
  try {
    return await auth();
  } catch {
    // Auth.js may throw when a route is invoked outside a request context.
    // Treat that as unauthenticated rather than exposing an implementation error.
    return null;
  }
}

export async function GET(): Promise<Response> {
  const session = await resolveDataExportSession();
  if (!session?.user?.id) return createErrorResponse("UNAUTHORIZED");

  try {
    const exportData = await buildAccountDataExport(session.user.id);
    if (!exportData) return createErrorResponse("NOT_FOUND");

    return new Response(JSON.stringify(exportData), {
      headers: {
        "Cache-Control": "private, no-store",
        "Content-Type": "application/json; charset=utf-8",
        "Content-Disposition": `attachment; filename="skillos-account-export-${new Date().toISOString().slice(0, 10)}.json"`,
      },
    });
  } catch (error) {
    const classified = classifyError(error);
    logServerError(error, {
      route: "/api/user/data-export",
      requestId: classified.requestId,
      method: "GET",
      userId: session.user.id,
    });
    return createErrorResponse(classified.code, { requestId: classified.requestId });
  }
}
