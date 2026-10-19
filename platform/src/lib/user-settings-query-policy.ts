export const USER_SETTINGS_STALE_TIME_MS = 5 * 60_000;

export function getUserSettingsQueryKey(userId: string) {
  return ["user", userId, "settings"] as const;
}

export function getUserSettingsQueryPolicy() {
  return {
    staleTime: USER_SETTINGS_STALE_TIME_MS,
    refetchOnWindowFocus: false as const,
    refetchOnReconnect: false as const,
    retry: false as const,
  };
}
