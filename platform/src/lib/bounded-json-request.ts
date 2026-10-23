export type BoundedJsonRequestResult =
  | { status: "ok"; body: unknown }
  | { status: "too_large" }
  | { status: "invalid_json" };

export interface BoundedJsonRequestOptions {
  /** Maximum UTF-8 body size; invalid or oversized Content-Length is rejected before reading. */
  maxBytes: number;
  /** Use this value when a request has an empty body, for optional JSON payloads. */
  emptyBodyValue?: unknown;
  /** Distinguishes an explicitly supported empty body from malformed missing JSON. */
  allowEmptyBody?: boolean;
}

/** Reads and parses one JSON request without buffering more than maxBytes. */
export async function readBoundedJsonRequest(
  request: Request,
  options: BoundedJsonRequestOptions,
): Promise<BoundedJsonRequestResult> {
  if (!Number.isSafeInteger(options.maxBytes) || options.maxBytes < 1) {
    throw new RangeError("maxBytes must be a positive safe integer.");
  }

  const contentLengthHeader = request.headers.get("content-length");
  if (contentLengthHeader !== null) {
    const contentLength = Number(contentLengthHeader);
    if (!Number.isSafeInteger(contentLength) || contentLength < 0) return { status: "invalid_json" };
    if (contentLength > options.maxBytes) return { status: "too_large" };
  }

  const reader = request.body?.getReader();
  if (!reader) {
    return options.allowEmptyBody
      ? { status: "ok", body: options.emptyBodyValue }
      : { status: "invalid_json" };
  }

  const chunks: Uint8Array[] = [];
  let bodyBytes = 0;
  try {
    while (true) {
      const chunk = await reader.read();
      if (chunk.done) break;
      bodyBytes += chunk.value.byteLength;
      if (bodyBytes > options.maxBytes) {
        await reader.cancel().catch(() => undefined);
        return { status: "too_large" };
      }
      chunks.push(chunk.value);
    }
  } catch {
    return { status: "invalid_json" };
  } finally {
    reader.releaseLock();
  }

  if (bodyBytes === 0 && options.allowEmptyBody) {
    return { status: "ok", body: options.emptyBodyValue };
  }

  const bodyBytesBuffer = new Uint8Array(bodyBytes);
  let byteOffset = 0;
  for (const chunk of chunks) {
    bodyBytesBuffer.set(chunk, byteOffset);
    byteOffset += chunk.byteLength;
  }

  try {
    const bodyText = new TextDecoder("utf-8", { fatal: true }).decode(bodyBytesBuffer);
    return { status: "ok", body: JSON.parse(bodyText) as unknown };
  } catch {
    return { status: "invalid_json" };
  }
}
