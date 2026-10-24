export type McpAuthorizationMethod = "workflow_token" | "oauth" | "api_key" | "session";

const API_KEY_PERMISSION_SCOPES = new Set(["read", "write", "admin", "mcp:read", "mcp:write", "mcp:admin"]);

function splitScopes(scope: string): string[] {
  return scope.split(/[\s,]+/).map((entry) => entry.trim()).filter(Boolean);
}

function isPermissionScopeList(scopeEntries: string[]): boolean {
  return scopeEntries.length > 0 && scopeEntries.every((entry) => API_KEY_PERMISSION_SCOPES.has(entry));
}

/** Skill activation returns skill content and therefore requires read permission. */
export function canActivateMcpSkill(authorizationMethod: McpAuthorizationMethod, scope: string): boolean {
  if (authorizationMethod === "oauth") {
    const oauthScopes = splitScopes(scope);
    return oauthScopes.includes("mcp:read") || oauthScopes.includes("mcp:admin");
  }

  if (authorizationMethod === "api_key") {
    if (scope === "full" || scope === "read_only") return true;
    const permissionScopes = splitScopes(scope);
    if (isPermissionScopeList(permissionScopes)) {
      return permissionScopes.includes("read") || permissionScopes.includes("admin") ||
        permissionScopes.includes("mcp:read") || permissionScopes.includes("mcp:admin");
    }
  }

  // Workflow tokens have a separate active-run and skill allowlist check; a
  // browser session is authenticated by its cookie/session resolver.
  return true;
}

/**
 * Only legacy API-key scope values are skill-name allowlists. OAuth scopes,
 * workflow token scopes, and session identity are handled by their own gates.
 */
export function getMcpSkillAllowlist(
  authorizationMethod: McpAuthorizationMethod,
  scope: string,
): string[] | null {
  if (authorizationMethod !== "api_key" || scope === "full" || scope === "read_only") return null;
  if (isPermissionScopeList(splitScopes(scope))) return null;
  return scope.split(",").map((scopeEntry) => scopeEntry.trim());
}
