/**
 * SSRF Guard Unit Tests
 */
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { validateUrlSafety } from "./ssrf-guard";

describe("SSRF Guard", () => {
  test("allows legitimate public HTTPS and HTTP URLs", () => {
    const validUrls = [
      "https://en.wikipedia.org/wiki/Artificial_intelligence",
      "https://github.com/Joshanihub/SkillOS",
      "http://example.com",
      "https://docs.anthropic.com/en/docs",
      "https://founderskillos.xyz/docs",
    ];

    for (const url of validUrls) {
      const res = validateUrlSafety(url);
      assert.strictEqual(res.safe, true, `Expected "${url}" to be safe`);
      assert.ok(res.normalizedUrl);
    }
  });

  test("blocks non-HTTP protocols", () => {
    const dangerousProtocols = [
      "file:///etc/passwd",
      "ftp://anonymous@ftp.example.com",
      "gopher://gopher.floodgap.com",
      "data:text/html,<script>alert(1)</script>",
      "javascript:alert(1)",
    ];

    for (const url of dangerousProtocols) {
      const res = validateUrlSafety(url);
      assert.strictEqual(res.safe, false, `Expected "${url}" to be rejected`);
      assert.ok(res.reason?.includes("Unsupported protocol") || res.reason?.includes("Malformed"));
    }
  });

  test("blocks cloud instance metadata service (169.254.169.254)", () => {
    const metadataEndpoints = [
      "http://169.254.169.254/latest/meta-data/",
      "http://169.254.169.254/computeMetadata/v1/",
      "http://169.254.1.1/internal",
      "http://metadata.google.internal/computeMetadata/v1/",
      "http://instance-data/latest/meta-data/",
    ];

    for (const url of metadataEndpoints) {
      const res = validateUrlSafety(url);
      assert.strictEqual(res.safe, false, `Expected "${url}" to be blocked as metadata`);
    }
  });

  test("blocks loopback addresses and hostnames", () => {
    const loopbacks = [
      "http://localhost:3000",
      "http://localhost:8080/api",
      "http://127.0.0.1:3000",
      "http://127.0.1.1",
      "http://[::1]:8080",
      "http://0.0.0.0:80",
    ];

    for (const url of loopbacks) {
      const res = validateUrlSafety(url);
      assert.strictEqual(res.safe, false, `Expected "${url}" to be blocked as loopback`);
    }
  });

  test("blocks RFC 1918 private IP ranges", () => {
    const privateIps = [
      "http://10.0.0.1/dashboard",
      "http://10.255.255.254",
      "http://172.16.0.1",
      "http://172.31.255.255",
      "http://192.168.1.1/admin",
      "http://192.168.0.100:8080",
    ];

    for (const url of privateIps) {
      const res = validateUrlSafety(url);
      assert.strictEqual(res.safe, false, `Expected "${url}" to be blocked as private IP`);
    }
  });

  test("blocks dangerous internal infrastructure ports", () => {
    const internalPorts = [
      "http://example.com:22",    // SSH
      "http://example.com:2375",  // Docker
      "http://example.com:5432",  // PostgreSQL
      "http://example.com:6379",  // Redis
      "http://example.com:27017", // MongoDB
    ];

    for (const url of internalPorts) {
      const res = validateUrlSafety(url);
      assert.strictEqual(res.safe, false, `Expected "${url}" to be blocked due to port`);
      assert.ok(res.reason?.includes("restricted for security"));
    }
  });

  test("blocks decimal/hex IP bypasses", () => {
    const bypasses = [
      "http://2130706433", // 127.0.0.1 decimal
      "http://0x7f000001", // 127.0.0.1 hex
    ];

    for (const url of bypasses) {
      const res = validateUrlSafety(url);
      assert.strictEqual(res.safe, false, `Expected "${url}" to be blocked`);
    }
  });
});
