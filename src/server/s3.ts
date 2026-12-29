import "server-only";

import {
  CreateBucketCommand,
  DeleteObjectCommand,
  GetObjectCommand,
  HeadBucketCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";

import { env } from "@/env";
import { logger } from "@/lib/logger";

/** False when the S3 keys are not configured; upload UIs show a hint instead. */
export const storageEnabled = Boolean(env.S3_ACCESS_KEY_ID && env.S3_SECRET_ACCESS_KEY);

const globalForS3 = globalThis as unknown as { s3?: S3Client };

function client() {
  if (!storageEnabled) throw new Error("Storage is not configured: set the S3_* variables (see .env.example).");
  globalForS3.s3 ??= new S3Client({
    endpoint: env.S3_ENDPOINT,
    region: env.S3_REGION,
    forcePathStyle: env.S3_FORCE_PATH_STYLE,
    credentials: { accessKeyId: env.S3_ACCESS_KEY_ID!, secretAccessKey: env.S3_SECRET_ACCESS_KEY! },
  });
  return globalForS3.s3;
}

/** The bucket that holds every receipt and document (`S3_BUCKET`, "finance" by default). */
export const bucket = env.S3_BUCKET;

const ensured = new Set<string>();

/**
 * Creates the bucket on first use, so a fresh MinIO works without setup. With a provider
 * where the app may not create buckets, create it up front and this becomes a no-op check.
 */
async function ensureBucket(bucket: string) {
  if (ensured.has(bucket)) return;
  try {
    await client().send(new HeadBucketCommand({ Bucket: bucket }));
  } catch (error) {
    const status = (error as { $metadata?: { httpStatusCode?: number } }).$metadata?.httpStatusCode;
    if (status !== 404) throw error;
    await client().send(new CreateBucketCommand({ Bucket: bucket }));
    logger.info({ bucket }, "created storage bucket");
  }
  ensured.add(bucket);
}

export async function putObject(input: { bucket: string; key: string; body: Uint8Array; contentType: string }) {
  await ensureBucket(input.bucket);
  await client().send(
    new PutObjectCommand({
      Bucket: input.bucket,
      Key: input.key,
      Body: input.body,
      ContentType: input.contentType,
      ContentLength: input.body.byteLength,
    }),
  );
}

export async function getObject(bucket: string, key: string) {
  const result = await client().send(new GetObjectCommand({ Bucket: bucket, Key: key }));
  if (!result.Body) throw new Error(`Empty object: ${bucket}/${key}`);
  return { body: result.Body.transformToWebStream(), contentLength: result.ContentLength };
}

/** Deletes every object whose key starts with `prefix`. */
export async function deletePrefix(bucket: string, prefix: string) {
  let next: string | undefined;
  do {
    const page = await client().send(new ListObjectsV2Command({ Bucket: bucket, Prefix: prefix, ContinuationToken: next }));
    // One at a time: not every S3-compatible service takes a batch.
    for (const object of page.Contents ?? []) await deleteObject(bucket, object.Key!);
    next = page.NextContinuationToken;
  } while (next);
}

export async function deleteObject(bucket: string, key: string) {
  await client().send(new DeleteObjectCommand({ Bucket: bucket, Key: key }));
}
