import assert from "node:assert/strict";
import test from "node:test";
import { summarizeHealthScan } from "./health-scan-contract";

test("live passing probes can report healthy within the declared scan scope", () => {
  assert.equal(summarizeHealthScan([{ status: "ok", evidence: "live" }]), "healthy");
});

test("configuration presence alone cannot report healthy", () => {
  assert.equal(summarizeHealthScan([{ status: "ok", evidence: "configuration" }]), "inconclusive");
});

test("a live warning reports degraded and a failed check reports critical", () => {
  assert.equal(summarizeHealthScan([{ status: "warn", evidence: "live" }]), "degraded");
  assert.equal(summarizeHealthScan([{ status: "error", evidence: "live" }]), "critical");
});

test("an empty scan is inconclusive instead of passing vacuously", () => {
  assert.equal(summarizeHealthScan([]), "inconclusive");
});
