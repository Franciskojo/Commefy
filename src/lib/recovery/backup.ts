import { BSON } from "mongodb";
import { createHash, timingSafeEqual } from "node:crypto";
import { gunzipSync, gzipSync } from "node:zlib";

export const BACKUP_SCHEMA_VERSION = 1;

export interface BackupCollectionManifest {
  name: string;
  count: number;
  file: string;
  sha256: string;
  bytes: number;
}

export interface BackupManifest {
  version: number;
  service: string;
  database: string;
  createdAt: string;
  keyId: string;
  collections: BackupCollectionManifest[];
}

export function computeSha256(buf: Buffer): string {
  return createHash("sha256").update(buf).digest("hex");
}

/**
 * Serializes an array of MongoDB documents using Canonical Extended JSON (preserving
 * ObjectId, Date, Int64, Decimal128, Binary, etc.) and compresses with gzip.
 */
export function serializeCollectionEjson(docs: unknown[]): Buffer {
  const jsonText = BSON.EJSON.stringify(docs, { relaxed: false });
  return gzipSync(Buffer.from(jsonText, "utf8"));
}

/**
 * Decompresses and parses a gzip-compressed Extended JSON backup payload back into
 * native BSON/JS documents (`ObjectId`, `Date`, plain numbers, etc.).
 */
export function deserializeCollectionEjson(gzBuffer: Buffer): Record<string, unknown>[] {
  const raw = gunzipSync(gzBuffer).toString("utf8");
  const parsed = BSON.EJSON.parse(raw, { relaxed: true });
  if (!Array.isArray(parsed)) {
    throw new Error("Invalid backup payload: expected a JSON array of documents");
  }
  return parsed as Record<string, unknown>[];
}

/**
 * Constant-time verification of a backup file's SHA-256 hex digest.
 */
export function verifyBackupPayload(gzBuffer: Buffer, expectedSha256: string): boolean {
  const actualHex = computeSha256(gzBuffer);
  const expectedHex = expectedSha256.trim().toLowerCase();
  if (actualHex.length !== expectedHex.length) {
    return false;
  }
  return timingSafeEqual(Buffer.from(actualHex, "utf8"), Buffer.from(expectedHex, "utf8"));
}
