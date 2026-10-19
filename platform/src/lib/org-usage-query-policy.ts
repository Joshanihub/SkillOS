export const ORG_USAGE_STALE_TIME_MS = 3 * 60_000;

export function getOrgUsageQueryKey(userId: string, orgId: string) {
  return ["user", userId, "org", orgId, "usage"] as const;
}

export function getOrgUsageQueryPolicy() {
  return {
    staleTime: ORG_USAGE_STALE_TIME_MS,
    refetchOnWindowFocus: false as const,
    refetchOnReconnect: false as const,
    retry: false as const,
  };
}
