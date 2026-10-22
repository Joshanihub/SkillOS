import assert from "node:assert/strict";
import test from "node:test";
import { QueryClient } from "@tanstack/react-query";
import {
  DEFAULT_UPDATES_POLL_INTERVAL_MS,
  deduplicateUpdateEvents,
  getSectionUpdatesQueryKey,
  getSectionViewKey,
  getSectionsToMarkRead,
  getUpdateEventSections,
  getUpdatesQueryKey,
  getUpdatesQueryPolicy,
} from "./updates-query-policy";

test("updates query policy avoids focus fetches, hidden polling, and retries", () => {
  assert.deepEqual(getUpdatesQueryPolicy(30_000), {
    staleTime: 30_000,
    refetchInterval: 30_000,
    refetchIntervalInBackground: false,
    refetchOnWindowFocus: false,
    retry: false,
  });
});

test("updates polling never falls below the platform minimum", () => {
  assert.equal(getUpdatesQueryPolicy(1_000).refetchInterval, 30_000);
  assert.equal(DEFAULT_UPDATES_POLL_INTERVAL_MS, 300_000);
});

test("private updates cache keys are isolated by user", () => {
  assert.notDeepEqual(getUpdatesQueryKey("user-a"), getUpdatesQueryKey("user-b"));
  assert.deepEqual(getUpdatesQueryKey("user-a"), ["user", "user-a", "new-content"]);
  assert.notDeepEqual(
    getSectionUpdatesQueryKey("user-a", "skills", 3),
    getSectionUpdatesQueryKey("user-b", "skills", 3)
  );
});

test("marking the aggregate marketplace read clears every contributing badge", () => {
  assert.deepEqual(getSectionsToMarkRead("marketplace"), ["marketplace", "skills", "connectors", "workflows"]);
});

test("marking a marketplace subsection read preserves other subsection counts", () => {
  assert.deepEqual(getSectionsToMarkRead("marketplace-connectors"), ["connectors"]);
  assert.deepEqual(getSectionsToMarkRead("skills"), ["skills"]);
});

test("marketplace subsection queries use the same section key as read state", () => {
  assert.equal(getSectionViewKey("marketplace-skills"), "skills");
  assert.equal(getSectionViewKey("marketplace-connectors"), "connectors");
  assert.deepEqual(getUpdateEventSections("marketplace-workflows"), ["workflows"]);
  assert.deepEqual(getUpdateEventSections("marketplace"), ["marketplace", "skills", "connectors", "workflows"]);
});

test("marketplace event feeds de-duplicate a changelog item published to several sections", () => {
  const events = [
    { id: "event-a", itemType: "changelog", itemRef: "entry-a", section: "skills", readAt: new Date("2026-10-21T10:00:00Z") },
    { id: "event-b", itemType: "changelog", itemRef: "entry-a", section: "connectors", readAt: null },
    { id: "event-c", itemType: "workflow", itemRef: "entry-a", section: "workflows" },
    { id: "event-d", itemType: null, itemRef: null },
    { id: "event-e", itemType: null, itemRef: null },
  ];

  assert.deepEqual(deduplicateUpdateEvents(events), [events[1], events[2], events[3], events[4]]);
});

test("simultaneous reads for one user share a single request", async () => {
  const queryClient = new QueryClient();
  let requestCount = 0;
  let finishRequest: ((response: string) => void) | undefined;
  const queryKey = getUpdatesQueryKey("user-a");
  const queryOptions = {
    ...getUpdatesQueryPolicy(30_000),
    queryKey,
    queryFn: () => {
      requestCount += 1;
      return new Promise<string>((resolve) => {
        finishRequest = resolve;
      });
    },
  };

  const firstRead = queryClient.fetchQuery(queryOptions);
  const secondRead = queryClient.fetchQuery(queryOptions);
  assert.equal(requestCount, 1);
  finishRequest?.("counts");
  assert.deepEqual(await Promise.all([firstRead, secondRead]), ["counts", "counts"]);
  queryClient.clear();
});

test("a failed read is not retried", async () => {
  const queryClient = new QueryClient();
  let requestCount = 0;

  await assert.rejects(
    queryClient.fetchQuery({
      ...getUpdatesQueryPolicy(30_000),
      queryKey: getUpdatesQueryKey("user-a"),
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

test("a fresh section response is reused when its panel is reopened", async () => {
  const queryClient = new QueryClient();
  let requestCount = 0;
  const queryKey = getSectionUpdatesQueryKey("user-a", "skills", 3);
  const queryOptions = {
    queryKey,
    staleTime: 5 * 60_000,
    queryFn: async () => {
      requestCount += 1;
      return ["one update"];
    },
  };

  await queryClient.fetchQuery(queryOptions);
  await queryClient.fetchQuery(queryOptions);

  assert.equal(requestCount, 1);
  queryClient.clear();
});
