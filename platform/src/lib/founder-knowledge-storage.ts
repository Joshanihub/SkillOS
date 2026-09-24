import "server-only";

import { GetObjectCommand, HeadObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";

const R2_REGION = "auto";
const UPLOAD_URL_TTL_SECONDS = 5 * 60;

interface R2Configuration {
  accountId: string;
  accessKeyId: string;
  secretAccessKey: string;
  bucketName: string;
}

export class FounderKnowledgeStorageConfigurationError extends Error {
  public constructor(message: string) {
    super(message);
    this.name = "FounderKnowledgeStorageConfigurationError";
  }
}

function getR2Configuration(): R2Configuration {
  const accountId = process.env.R2_ACCOUNT_ID?.trim();
  const accessKeyId = process.env.R2_ACCESS_KEY_ID?.trim();
  const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY?.trim();
  const bucketName = process.env.R2_BUCKET_NAME?.trim();

  if (!accountId || !accessKeyId || !secretAccessKey || !bucketName) {
    throw new FounderKnowledgeStorageConfigurationError(
      "Private media storage is not configured. Set R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, and R2_BUCKET_NAME.",
    );
  }

  return { accountId, accessKeyId, secretAccessKey, bucketName };
}

function createR2Client(configuration: R2Configuration): S3Client {
  return new S3Client({
    region: R2_REGION,
    endpoint: `https://${configuration.accountId}.r2.cloudflarestorage.com`,
    credentials: {
      accessKeyId: configuration.accessKeyId,
      secretAccessKey: configuration.secretAccessKey,
    },
  });
}

export function assertFounderKnowledgeStorageConfigured(): void {
  getR2Configuration();
}

function filenameSegment(filename: string): string {
  const normalizedFilename = filename.normalize("NFKC").replace(/[^a-zA-Z0-9._-]/g, "-").replace(/-+/g, "-");
  return normalizedFilename.slice(0, 120) || "upload";
}

/**
 * Creates a short-lived, content-type-bound direct upload URL for one private object.
 *
 * Failure modes:
 * - Throws FounderKnowledgeStorageConfigurationError when R2 credentials are absent.
 * - Throws on a provider signing failure; callers must leave the intake item pending.
 */
export async function createFounderKnowledgeUploadUrl(input: {
  ownerId: string;
  itemId: string;
  filename: string;
  contentType: string;
}): Promise<{ objectKey: string; uploadUrl: string }> {
  const configuration = getR2Configuration();
  const objectKey = `founder-knowledge/${input.ownerId}/${input.itemId}/${filenameSegment(input.filename)}`;
  const client = createR2Client(configuration);
  const uploadUrl = await getSignedUrl(
    client,
    new PutObjectCommand({
      Bucket: configuration.bucketName,
      Key: objectKey,
      ContentType: input.contentType,
      Metadata: { "owner-id": input.ownerId, "knowledge-item-id": input.itemId },
    }),
    { expiresIn: UPLOAD_URL_TTL_SECONDS },
  );
  return { objectKey, uploadUrl };
}

/**
 * Reads object metadata without returning the private media payload.
 * Throws if the object does not exist or R2 rejects the request.
 */
export async function getFounderKnowledgeMediaMetadata(objectKey: string): Promise<{ contentType: string; contentLength: number }> {
  const configuration = getR2Configuration();
  const output = await createR2Client(configuration).send(
    new HeadObjectCommand({ Bucket: configuration.bucketName, Key: objectKey }),
  );
  if (!output.ContentType || output.ContentLength === undefined) {
    throw new Error("The uploaded object did not include required media metadata.");
  }
  return { contentType: output.ContentType, contentLength: output.ContentLength };
}

/**
 * Downloads private media for server-side extraction only. This function must never
 * be called from a client-facing route or return the bytes to a browser.
 */
export async function readFounderKnowledgeMedia(objectKey: string): Promise<{ contentType: string; bytes: Uint8Array }> {
  const configuration = getR2Configuration();
  const output = await createR2Client(configuration).send(
    new GetObjectCommand({ Bucket: configuration.bucketName, Key: objectKey }),
  );
  if (!output.Body || !output.ContentType) {
    throw new Error("The private media object is unreadable.");
  }
  return { contentType: output.ContentType, bytes: await output.Body.transformToByteArray() };
}
