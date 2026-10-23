import { auth } from "@/lib/auth";
import { validateApiKey } from "@/lib/entitlements";

export interface UserApiCaller {
  userId: string;
  scope: "session" | "full" | "read_only";
}

export type UserApiAuthorization =
  | { ok: true; caller: UserApiCaller | null }
  | { ok: false; status: 401 | 403 | 503; code: string; error: string };

type SessionResolver = () => Promise<{ user?: { id?: string | null } } | null>;
type ApiKeyResolver = (key: string) => Promise<{ valid: boolean; userId?: string; scope?: string }>;

export async function resolveUserApiCaller(
  request: Request,
  options: {
    requiredScope?: "read" | "write";
    allowAnonymous?: boolean;
    resolveSession?: SessionResolver;
    resolveApiKey?: ApiKeyResolver;
  } = {},
): Promise<UserApiAuthorization> {
  const requiredScope = options.requiredScope ?? "read";
  const authorization = request.headers.get("authorization");

  if (authorization !== null) {
    const match = authorization.match(/^Bearer ([^\s]+)$/);
    if (!match) return { ok: false, status: 401, code: "UNAUTHORIZED", error: "A valid bearer API key is required." };

    let keyResult: Awaited<ReturnType<ApiKeyResolver>>;
    try {
      keyResult = await (options.resolveApiKey ?? validateApiKey)(match[1]);
    } catch {
      return { ok: false, status: 503, code: "AUTH_UNAVAILABLE", error: "API key authorization is temporarily unavailable." };
    }

    if (!keyResult.valid || !keyResult.userId) {
      return { ok: false, status: 401, code: "UNAUTHORIZED", error: "The API key is invalid or expired." };
    }
    if (keyResult.scope !== "full" && keyResult.scope !== "read_only") {
      return { ok: false, status: 403, code: "INVALID_KEY_SCOPE", error: "The API key does not have a supported permission scope." };
    }
    if (requiredScope === "write" && keyResult.scope !== "full") {
      return { ok: false, status: 403, code: "INSUFFICIENT_KEY_SCOPE", error: "This operation requires a full-scope API key." };
    }

    return { ok: true, caller: { userId: keyResult.userId, scope: keyResult.scope } };
  }

  let session: Awaited<ReturnType<SessionResolver>>;
  try {
    session = await (options.resolveSession ?? auth)();
  } catch {
    return { ok: false, status: 503, code: "AUTH_UNAVAILABLE", error: "Session authorization is temporarily unavailable." };
  }

  const userId = session?.user?.id;
  if (userId) return { ok: true, caller: { userId, scope: "session" } };
  if (options.allowAnonymous) return { ok: true, caller: null };
  return { ok: false, status: 401, code: "UNAUTHORIZED", error: "Authentication is required." };
}
