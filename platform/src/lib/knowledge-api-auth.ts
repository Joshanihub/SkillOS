import { isAccountActive } from "@/lib/account-status";
import { prisma } from "@/lib/prisma";
import { resolveUserApiCaller } from "@/lib/user-api-auth";

type KnowledgeScope = "read" | "write";

type KnowledgeAdminAccount = {
  accountStatus: string;
  role: string;
  platformOwnership: { id: string } | null;
};

export type KnowledgeAuthorizationResult =
  | { ok: true; userId: string }
  | { ok: false; status: 401 | 403 | 503; code: string; error: string };

/** Enforces active identity, API-key operation scope, and the knowledge-admin role. */
export async function authorizeKnowledgeAdministrator(
  request: Request,
  requiredScope: KnowledgeScope,
  dependencies: {
    resolveSession?: () => Promise<{ user?: { id?: string | null } } | null>;
    resolveApiKey?: (key: string) => Promise<{ valid: boolean; userId?: string; scope?: string }>;
    findUser?: (userId: string) => Promise<KnowledgeAdminAccount | null>;
  } = {},
): Promise<KnowledgeAuthorizationResult> {
  const authorization = await resolveUserApiCaller(request, {
    requiredScope,
    resolveSession: dependencies.resolveSession,
    resolveApiKey: dependencies.resolveApiKey,
  });

  if (!authorization.ok) return authorization;
  if (!authorization.caller) {
    return { ok: false, status: 401, code: "UNAUTHORIZED", error: "Authentication is required." };
  }

  let user: KnowledgeAdminAccount | null;
  try {
    user = dependencies.findUser
      ? await dependencies.findUser(authorization.caller.userId)
      : await prisma.user.findUnique({
          where: { id: authorization.caller.userId },
          select: { accountStatus: true, role: true, platformOwnership: { select: { id: true } } },
        });
  } catch {
    return { ok: false, status: 503, code: "AUTH_UNAVAILABLE", error: "Knowledge authorization is temporarily unavailable." };
  }

  if (!user || !isAccountActive(user.accountStatus)) {
    return { ok: false, status: 401, code: "UNAUTHORIZED", error: "The account is not active." };
  }
  if (user.role !== "admin" && !user.platformOwnership) {
    return { ok: false, status: 403, code: "FORBIDDEN", error: "Knowledge administration access is required." };
  }

  return { ok: true, userId: authorization.caller.userId };
}
