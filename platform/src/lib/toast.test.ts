import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { toast, ToastItem } from "./toast";

beforeEach(() => {
  toast.clearAll();
});

test("toast - creates typed notifications and notifies subscribers", () => {
  let emittedToasts: ToastItem[] = [];
  const unsubscribe = toast.subscribe((toasts) => {
    emittedToasts = toasts;
  });

  const id1 = toast.success("Operation completed successfully");
  assert.equal(emittedToasts.length, 1);
  assert.equal(emittedToasts[0].id, id1);
  assert.equal(emittedToasts[0].type, "success");
  assert.equal(emittedToasts[0].message, "Operation completed successfully");

  const id2 = toast.error("Something went wrong");
  assert.equal(emittedToasts.length, 2);
  assert.equal(emittedToasts[1].id, id2);
  assert.equal(emittedToasts[1].type, "error");

  toast.dismiss(id1);
  assert.equal(emittedToasts.length, 1);
  assert.equal(emittedToasts[0].id, id2);

  unsubscribe();
});

test("toast - handles promise resolution", async () => {
  let emittedToasts: ToastItem[] = [];
  toast.subscribe((toasts) => {
    emittedToasts = toasts;
  });

  const resolved = await toast.promise(
    Promise.resolve({ status: "ok" }),
    {
      loading: "Saving changes...",
      success: "Changes saved!",
      error: "Could not save changes.",
    }
  );

  assert.equal(resolved.status, "ok");
  // The final state should show the success toast
  assert.equal(emittedToasts.some((t) => t.type === "success" && t.message === "Changes saved!"), true);
});

test("toast - handles promise rejection", async () => {
  let emittedToasts: ToastItem[] = [];
  toast.subscribe((toasts) => {
    emittedToasts = toasts;
  });

  await assert.rejects(
    async () => {
      await toast.promise(
        Promise.reject(new Error("Network disconnect")),
        {
          loading: "Submitting...",
          success: "Submitted!",
          error: "Submission failed.",
        }
      );
    },
    { message: "Network disconnect" }
  );

  assert.equal(emittedToasts.some((t) => t.type === "error" && t.message === "Submission failed."), true);
});
