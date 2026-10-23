import assert from "node:assert/strict";
import { test } from "node:test";
import { z } from "zod";

test("array max rejects oversized input before running item validation", () => {
  let parsedItemCount = 0;
  const boundedArraySchema = z.array(
    z.string().superRefine(() => {
      parsedItemCount += 1;
    }),
  ).max(2);

  const parsed = boundedArraySchema.safeParse(["one", "two", "three"]);

  assert.equal(parsed.success, false);
  assert.equal(parsedItemCount, 0);
});
