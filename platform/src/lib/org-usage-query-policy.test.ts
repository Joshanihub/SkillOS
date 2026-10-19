import assert from "node:assert/strict";
import test from "node:test";
import { QueryClient } from "@tanstack/react-query";
import {
  getOrgUsageQueryKey,
  getOrgUsageQueryPolicy,
  ORG_USAGE_STALE_TIME_MS,
} from "./org-usage-query-policy";

test("organization usage cache keys include both user and organization", () => {
  const userAOrg1 = getOrgUsageQueryKey("user-a", "org-1");
  assert.deepEqual(userAOrg1, ["user", "user-a", "org", "org-1", "usage"]);
  assert.notDeepEqual(userAOrg1, getOrgUsageQueryKey("user-b", "org-1"));
  assert.notDeepEqual(userAOrg1, getOrgUsageQueryKey("user-a", "org-2"));
});

test("organization usage cache lifetime matches the server cache window", () => {
  assert.deepEqual(getOrgUsageQueryPolicy(), {
    staleTime: 3 * 60_000,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    retry: false,
  });
  assert.equal(ORG_USAGE_STALE_TIME_MS, 180_000);
});

test("server-provided usage is reused without an immediate client request", async () => {
  const queryClient = new QueryClient();
  const queryKey = getOrgUsageQueryKey("user-a", "org-1");
  const serverUsage = { ordinaryUsed: 2, premiumUsed: 1 };
  let requestCount = 0;
  queryClient.setQueryData(queryKey, serverUsage);

  const usage = await queryClient.fetchQuery({
    ...getOrgUsageQueryPolicy(),
    queryKey,
    queryFn: async () => {
      requestCount += 1;
      return { ordinaryUsed: 3, premiumUsed: 2 };
    },
  });

  assert.deepEqual(usage, serverUsage);
  assert.equal(requestCount, 0);
  queryClient.clear();
});
