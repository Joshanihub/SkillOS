import assert from "node:assert/strict";
import test from "node:test";
import { QueryClient } from "@tanstack/react-query";
import {
  getLatestChangelogQueryPolicy,
  LATEST_CHANGELOG_QUERY_KEY,
  LATEST_CHANGELOG_STALE_TIME_MS,
} from "./changelog-query-policy";

test("latest changelog reads use a bounded public cache policy without automatic retries", () => {
  assert.deepEqual(getLatestChangelogQueryPolicy(), {
    staleTime: 5 * 60_000,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    retry: false,
  });
  assert.equal(LATEST_CHANGELOG_STALE_TIME_MS, 300_000);
});

test("concurrent and fresh latest changelog reads share one request", async () => {
  const queryClient = new QueryClient();
  let requestCount = 0;
  let finishRequest: ((value: { entry: null }) => void) | undefined;
  const queryOptions = {
    ...getLatestChangelogQueryPolicy(),
    queryKey: LATEST_CHANGELOG_QUERY_KEY,
    queryFn: () => {
      requestCount += 1;
      return new Promise<{ entry: null }>((resolve) => {
        finishRequest = resolve;
      });
    },
  };

  const firstRead = queryClient.fetchQuery(queryOptions);
  const secondRead = queryClient.fetchQuery(queryOptions);
  assert.equal(requestCount, 1);
  finishRequest?.({ entry: null });
  await Promise.all([firstRead, secondRead]);
  await queryClient.fetchQuery(queryOptions);
  assert.equal(requestCount, 1);
  queryClient.clear();
});

test("a failed latest changelog read is not retried", async () => {
  const queryClient = new QueryClient();
  let requestCount = 0;

  await assert.rejects(
    queryClient.fetchQuery({
      ...getLatestChangelogQueryPolicy(),
      queryKey: LATEST_CHANGELOG_QUERY_KEY,
      queryFn: async () => {
        requestCount += 1;
        throw new Error("service unavailable");
      },
    }),
    /service unavailable/
  );

  assert.equal(requestCount, 1);
  queryClient.clear();
});
