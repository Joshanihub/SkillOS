import test from "node:test";
import assert from "node:assert/strict";
import { NextRequest } from "next/server";
import { GET } from "./route";

test("policy anchor route: returns signed anchor certificate with merkle root", async () => {
  const req = new NextRequest("http://localhost:3000/api/policy/anchor?verify=true");
  const res = await GET(req);

  assert.equal(res.status, 200);
  const data = await res.json();

  assert.ok(data.certificate);
  assert.equal(typeof data.certificate.merkleRoot, "string");
  assert.equal(data.certificate.merkleRoot.length, 64);
  assert.ok(data.certificate.leafCount >= 6);
  assert.ok(data.certificate.policies.length >= 6);
  assert.equal(data.verification?.valid, true);
});

test("policy anchor route: returns specific policy proof with verified inclusion", async () => {
  // First fetch the anchor to get a valid policy hash
  const initialReq = new NextRequest("http://localhost:3000/api/policy/anchor");
  const initialRes = await GET(initialReq);
  const initialData = await initialRes.json();
  const samplePolicy = initialData.certificate.policies[0];

  assert.ok(samplePolicy);
  const targetHash = samplePolicy.policyHash;

  // Now query specific policy proof
  const req = new NextRequest(`http://localhost:3000/api/policy/anchor?policyHash=${targetHash}`);
  const res = await GET(req);

  assert.equal(res.status, 200);
  const proofData = await res.json();

  assert.equal(proofData.policyHash, targetHash);
  assert.equal(proofData.proofValid, true);
  assert.ok(Array.isArray(proofData.proof));
});

test("policy anchor route: returns 404 for nonexistent policy hash", async () => {
  const req = new NextRequest("http://localhost:3000/api/policy/anchor?policyHash=deadbeef00000000000000000000000000000000000000000000000000000000");
  const res = await GET(req);

  assert.equal(res.status, 404);
  const data = await res.json();
  assert.equal(data.code, "POLICY_NOT_FOUND");
});

