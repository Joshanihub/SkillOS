import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import test from "node:test";

const CLI_SMOKE_TIMEOUT_MS = 30_000;
const cliSourcePath = path.join(__dirname, "index.ts");
const cliPackageRoot = path.resolve(__dirname, "..");
const cliDistPath = path.join(cliPackageRoot, "dist", "index.js");
const cliPackageManifest = JSON.parse(
  readFileSync(path.join(cliPackageRoot, "package.json"), "utf8"),
) as { version: string };

function runCli(...arguments_: string[]) {
  const runnerArgs = existsSync(cliDistPath)
    ? [cliDistPath, ...arguments_]
    : ["--import", "tsx", cliSourcePath, ...arguments_];

  return spawnSync(
    process.execPath,
    runnerArgs,
    {
      cwd: cliPackageRoot,
      encoding: "utf8",
      timeout: CLI_SMOKE_TIMEOUT_MS,
    },
  );
}

function invocationDetails(invocation: ReturnType<typeof runCli>): string {
  return JSON.stringify({
    status: invocation.status,
    signal: invocation.signal,
    error: invocation.error?.message,
    stdout: invocation.stdout,
    stderr: invocation.stderr,
  });
}

test("--version prints the package manifest version and exits successfully", () => {
  const invocation = runCli("--version");

  assert.equal(invocation.status, 0, invocationDetails(invocation));
  assert.equal(invocation.stdout.trim(), cliPackageManifest.version);
});

test("--help prints help and exits successfully", () => {
  const invocation = runCli("--help");

  assert.equal(invocation.status, 0, invocationDetails(invocation));
  assert.match(invocation.stdout, /Usage: skillos/);
});

test("unknown commands preserve a non-zero exit and actionable guidance", () => {
  const invocation = runCli("unknown-command");
  const output = `${invocation.stdout}${invocation.stderr}`;

  assert.equal(invocation.status, 1, invocationDetails(invocation));
  assert.match(output, /Unknown command/);
  assert.match(output, /skillos --help/);
});

test("serve rejects contradictory transports before starting a child runtime", () => {
  const invocation = runCli("serve", "--stdio", "--port", "39013");

  assert.equal(invocation.status, 1, invocationDetails(invocation));
  assert.match(invocation.stderr, /Choose one transport/);
});

test("serve rejects malformed and out-of-range ports before starting a child runtime", () => {
  for (const port of ["0", "65536", "1.5", "invalid"]) {
    const invocation = runCli("serve", "--port", port);

    assert.equal(invocation.status, 1, "invalid port " + port + ": " + invocationDetails(invocation));
    assert.match(invocation.stderr, /--port must be an integer between 1 and 65535/);
  }
});
