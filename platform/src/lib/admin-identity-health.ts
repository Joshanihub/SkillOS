export type AdminIdentityHealthStatus = "ok" | "warn" | "error";

export interface AdminIdentityHealth {
  status: AdminIdentityHealthStatus;
  detail: string;
}

export interface AdminIdentityHealthInput {
  configVersioned: boolean;
  resolvedEmailCount: number;
  resolvedGitHubHandleCount: number;
}

export function getAdminIdentityHealth({
  configVersioned,
  resolvedEmailCount,
  resolvedGitHubHandleCount,
}: AdminIdentityHealthInput): AdminIdentityHealth {
  if (!configVersioned) {
    return {
      status: "warn",
      detail: "ADMIN_CONFIG_VERSION is unset; the source-embedded bootstrap identity fallback remains enabled.",
    };
  }

  if (resolvedEmailCount < 1 || resolvedGitHubHandleCount < 1) {
    return {
      status: "error",
      detail: "Versioned admin configuration must resolve at least one email identity and one GitHub handle; admin authorization fails closed until both are configured.",
    };
  }

  return {
    status: "ok",
    detail: "Versioned admin identity sources resolve. Provider-account linkage and successful sign-in are checked separately.",
  };
}
