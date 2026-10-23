import assert from "node:assert/strict";
import test from "node:test";
import { CasCloudAdapterError, S3CasAdapter } from "./cas-cloud-adapters";

interface StubResponse { status: number; body: Buffer }

class ScriptedS3CasAdapter extends S3CasAdapter {
  readonly requests: Array<Readonly<Record<string, string>>> = [];

  constructor(private readonly responses: StubResponse[]) {
    super({
      bucket: "cas-test",
      endpoint: "https://objects.example.test",
      region: "test-region-1",
      accessKeyId: "test-access-key",
      secretAccessKey: "test-secret-key",
      keyPrefix: "cas/",
      forcePathStyle: true,
    });
  }

  protected override async _s3ListRequest(query: Readonly<Record<string, string>>): Promise<StubResponse> {
    this.requests.push(query);
    const response = this.responses.shift();
    if (!response) throw new Error("No scripted S3 list response remains.");
    return response;
  }
}

function listResponse(xml: string, status = 200): StubResponse {
  return { status, body: Buffer.from(xml, "utf8") };
}

test("S3 ListObjectsV2 follows continuation tokens and returns canonical CAS digests", async () => {
  const firstDigest = "aa" + "1".repeat(62);
  const secondDigest = "aa" + "2".repeat(62);
  const adapter = new ScriptedS3CasAdapter([
    listResponse(`<ListBucketResult><IsTruncated>true</IsTruncated><NextContinuationToken>page&amp;two</NextContinuationToken><Contents><Key>cas%2Faa%2F${firstDigest}</Key></Contents><Contents><Key>cas%2Faa%2Fmalformed</Key></Contents></ListBucketResult>`),
    listResponse(`<ListBucketResult><IsTruncated>false</IsTruncated><Contents><Key>cas%2Faa%2F${secondDigest}</Key></Contents></ListBucketResult>`),
  ]);

  assert.deepEqual(await adapter.list("aa"), [firstDigest, secondDigest]);
  assert.equal(adapter.requests.length, 2);
  assert.equal(adapter.requests[0]?.["list-type"], "2");
  assert.equal(adapter.requests[0]?.prefix, "cas/aa/aa");
  assert.equal(adapter.requests[1]?.["continuation-token"], "page&two");
});

test("S3 ListObjectsV2 signs its canonical query and preserves custom endpoint ports", async () => {
  let capturedUrl: URL | undefined;
  let capturedHeaders: Headers | undefined;
  const adapter = new S3CasAdapter({
    bucket: "cas-test",
    endpoint: "http://objects.example.test:9000",
    region: "test-region-1",
    accessKeyId: "test-access-key",
    secretAccessKey: "test-secret-key",
    keyPrefix: "cas/",
    forcePathStyle: true,
    fetchImplementation: async (input, init) => {
      capturedUrl = new URL(String(input));
      capturedHeaders = new Headers(init?.headers);
      return new Response("<ListBucketResult><IsTruncated>false</IsTruncated></ListBucketResult>", { status: 200 });
    },
  });

  assert.deepEqual(await adapter.list("aa"), []);
  assert.equal(capturedUrl?.host, "objects.example.test:9000");
  assert.equal(capturedUrl?.pathname, "/cas-test");
  assert.equal(capturedUrl?.search, "?encoding-type=url&list-type=2&max-keys=1000&prefix=cas%2Faa%2Faa");
  assert.equal(capturedHeaders?.get("host"), "objects.example.test:9000");

  const authorization = capturedHeaders?.get("authorization") ?? "";
  assert.match(authorization, /Credential=test-access-key\/\d{8}\/test-region-1\/s3\/aws4_request/);
  assert.match(authorization, /SignedHeaders=host;x-amz-content-sha256;x-amz-date/);
  assert.match(authorization, /Signature=[a-f\d]{64}$/);
});

test("S3 ListObjectsV2 fails closed on HTTP and malformed response errors", async () => {
  const forbidden = new ScriptedS3CasAdapter([listResponse("", 403)]);
  await assert.rejects(() => forbidden.list(), (error: unknown) => error instanceof CasCloudAdapterError && /HTTP 403/.test(error.message));

  const malformed = new ScriptedS3CasAdapter([listResponse("<ListBucketResult><Contents></ListBucketResult>")]);
  await assert.rejects(() => malformed.list(), (error: unknown) => error instanceof CasCloudAdapterError && /IsTruncated/.test(error.message));

  const missingToken = new ScriptedS3CasAdapter([listResponse("<ListBucketResult><IsTruncated>true</IsTruncated></ListBucketResult>")]);
  await assert.rejects(() => missingToken.list(), (error: unknown) => error instanceof CasCloudAdapterError && /continuation token/.test(error.message));
});

test("S3 listing validates digest prefixes before making a provider request", async () => {
  const adapter = new ScriptedS3CasAdapter([]);
  await assert.rejects(() => adapter.list("../../bucket"), (error: unknown) => error instanceof CasCloudAdapterError && /hexadecimal/.test(error.message));
  assert.equal(adapter.requests.length, 0);
});

test("S3 listing caps pagination and does not return a partial success", async () => {
  const pages = Array.from({ length: 10 }, (_, index) => listResponse(
    `<ListBucketResult><IsTruncated>true</IsTruncated><NextContinuationToken>page-${index + 1}</NextContinuationToken></ListBucketResult>`,
  ));
  const adapter = new ScriptedS3CasAdapter(pages);

  await assert.rejects(() => adapter.list(), (error: unknown) => error instanceof CasCloudAdapterError && /bounded limit/.test(error.message));
  assert.equal(adapter.requests.length, 10);
});

test("CAS health probe makes one non-mutating ListObjectsV2 request bounded to one key", async () => {
  const adapter = new ScriptedS3CasAdapter([
    listResponse("<ListBucketResult><IsTruncated>false</IsTruncated></ListBucketResult>"),
  ]);

  await adapter.checkHealth();

  assert.equal(adapter.requests.length, 1);
  assert.equal(adapter.requests[0]?.["list-type"], "2");
  assert.equal(adapter.requests[0]?.["max-keys"], "1");
  assert.equal(adapter.requests[0]?.prefix, "cas/");
});

test("CAS health probe fails closed when the provider denies access", async () => {
  const adapter = new ScriptedS3CasAdapter([listResponse("", 403)]);

  await assert.rejects(
    () => adapter.checkHealth(),
    (error: unknown) => error instanceof CasCloudAdapterError && /HEALTH.*HTTP 403/.test(error.message),
  );
});

test("CAS health probe rejects malformed provider responses", async () => {
  const adapter = new ScriptedS3CasAdapter([listResponse("<ListBucketResult></ListBucketResult>")]);

  await assert.rejects(
    () => adapter.checkHealth(),
    (error: unknown) => error instanceof CasCloudAdapterError && /HEALTH.*IsTruncated/.test(error.message),
  );
});
