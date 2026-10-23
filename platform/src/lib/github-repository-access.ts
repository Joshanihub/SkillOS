import "server-only";

import { prisma } from "@/lib/prisma";
import { decryptConnectorConfig } from "@/lib/connector-crypto";
import { normalizeGitHubRepositoryFullName } from "@/lib/github-workflow-event";

export const GITHUB_REPOSITORY_ACCESS_TIMEOUT_MS = 5_000;

export type GitHubRepositoryAccessResult =
  | { state: "authorized"; repository: string }
  | { state: "credential_missing" }
  | { state: "denied" }
  | { state: "provider_unavailable" };

/** Verify that this user's stored GitHub token can read the exact repository. */
export async function verifyGitHubRepositoryAccess(
  userId: string,
  repositoryFullName: string,
): Promise<GitHubRepositoryAccessResult> {
  const repository = normalizeGitHubRepositoryFullName(repositoryFullName);
  if (!repository || !userId.trim()) return { state: "denied" };

  let connection: { encryptedConfig: string } | null;
  try {
    connection = await prisma.userConnector.findFirst({
      where: {
        userId,
        revokedAt: null,
        connector: { is: { slug: "github", status: "active" } },
      },
      select: { encryptedConfig: true },
    });
  } catch {
    return { state: "provider_unavailable" };
  }
  if (!connection) return { state: "credential_missing" };

  let token: string;
  try {
    token = decryptConnectorConfig(connection.encryptedConfig).secret?.trim() ?? "";
  } catch {
    return { state: "provider_unavailable" };
  }
  if (!token) return { state: "credential_missing" };

  const [owner, repositoryName] = repository.split("/");
  let response: Response;
  try {
    response = await fetch(`https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repositoryName)}`, {
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: "application/vnd.github+json",
        "User-Agent": "SkillOS-Workflow-Repository-Check/1.0",
      },
      signal: AbortSignal.timeout(GITHUB_REPOSITORY_ACCESS_TIMEOUT_MS),
    });
  } catch {
    return { state: "provider_unavailable" };
  }

  if (response.status === 404 || response.status === 401) return { state: "denied" };
  if (response.status === 403) {
    return response.headers.get("x-ratelimit-remaining") === "0"
      ? { state: "provider_unavailable" }
      : { state: "denied" };
  }
  if (response.status === 429 || response.status >= 500) return { state: "provider_unavailable" };
  if (!response.ok) return { state: "provider_unavailable" };

  const body = await response.json().catch(() => null) as { full_name?: unknown } | null;
  if (normalizeGitHubRepositoryFullName(body?.full_name) !== repository) return { state: "denied" };
  return { state: "authorized", repository };
}
