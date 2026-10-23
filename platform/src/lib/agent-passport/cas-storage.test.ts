import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import * as fs from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";
import {
  getCasBlob,
  putCasBlob,
  resetCasStorageForTesting,
  CasStorageUnavailableError,
} from "./cas-storage";
import {
  InMemoryCasAdapter,
  registerCasCloudAdapter,
  resetCasCloudAdaptersForTesting,
} from "./cas-cloud-adapters";

const originalNodeEnv = process.env.NODE_ENV;

afterEach(() => {
  if (originalNodeEnv === undefined) Reflect.deleteProperty(process.env, "NODE_ENV");
  else Reflect.set(process.env, "NODE_ENV", originalNodeEnv);
  resetCasStorageForTesting();
  resetCasCloudAdaptersForTesting();
});

async function temporaryDirectory(): Promise<string> {
  return fs.mkdtemp(path.join(os.tmpdir(), "skillos-cas-test-"));
}

test("local CAS returns a reference only after a disk copy can be read", async (context) => {
  Reflect.set(process.env, "NODE_ENV", "test");
  resetCasCloudAdaptersForTesting();
  const directory = await temporaryDirectory();
  context.after(() => fs.rm(directory, { recursive: true, force: true }));

  const reference = await putCasBlob("audit evidence", { casStorageDir: directory, cloudPush: false });
  resetCasStorageForTesting();
  const bytes = await getCasBlob(reference.uri, { casStorageDir: directory });

  assert.equal(bytes.toString("utf8"), "audit evidence");
  assert.equal((await fs.stat(path.join(directory, `${reference.digestHex}.blob`))).isFile(), true);
});

test("CAS refuses success when local and cloud persistence both fail", async (context) => {
  Reflect.set(process.env, "NODE_ENV", "test");
  resetCasCloudAdaptersForTesting();
  const parent = await temporaryDirectory();
  context.after(() => fs.rm(parent, { recursive: true, force: true }));
  const notDirectory = path.join(parent, "ordinary-file");
  await fs.writeFile(notDirectory, "not a directory");

  await assert.rejects(
    putCasBlob("cannot persist", { casStorageDir: notDirectory, cloudPush: false }),
    CasStorageUnavailableError,
  );
});

test("production CAS requires a confirmed cloud copy even when local disk is writable", async (context) => {
  Reflect.set(process.env, "NODE_ENV", "production");
  resetCasCloudAdaptersForTesting();
  const directory = await temporaryDirectory();
  context.after(() => fs.rm(directory, { recursive: true, force: true }));

  await assert.rejects(
    putCasBlob("ephemeral production write", { casStorageDir: directory, cloudPush: false }),
    /durable cloud copy/i,
  );
});

test("confirmed cloud persistence supports cold reads when local disk is unavailable", async (context) => {
  Reflect.set(process.env, "NODE_ENV", "production");
  resetCasCloudAdaptersForTesting();
  const adapter = new InMemoryCasAdapter();
  registerCasCloudAdapter("test", adapter);
  const parent = await temporaryDirectory();
  context.after(() => fs.rm(parent, { recursive: true, force: true }));
  const notDirectory = path.join(parent, "ordinary-file");
  await fs.writeFile(notDirectory, "not a directory");

  const reference = await putCasBlob("remote durable copy", { casStorageDir: notDirectory });
  resetCasStorageForTesting();
  const bytes = await getCasBlob(reference.uri, { casStorageDir: notDirectory });

  assert.equal(bytes.toString("utf8"), "remote durable copy");
  assert.equal(adapter.size, 1);
});

test("cloud read failures stay distinguishable from a missing blob", async () => {
  Reflect.set(process.env, "NODE_ENV", "production");
  resetCasCloudAdaptersForTesting();
  registerCasCloudAdapter("broken-read", {
    driverName: "BrokenRead",
    async checkHealth() { throw new Error("remote timeout"); },
    async put() { return "broken://object"; },
    async get() { throw new Error("remote timeout"); },
    async has() { return false; },
    async list() { throw new Error("not implemented"); },
  });

  await assert.rejects(getCasBlob("cas://sha256:" + "a".repeat(64)), /remote timeout/);
});
