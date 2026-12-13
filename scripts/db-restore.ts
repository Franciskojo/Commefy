import { readFile } from "node:fs/promises";
import path from "node:path";
import type { AnyBulkWriteOperation, Document } from "mongodb";
import { closeMongo, getDb } from "@/lib/db/client";
import { ensureIndexes } from "@/lib/db/indexes";
import {
  BACKUP_SCHEMA_VERSION,
  deserializeCollectionEjson,
  verifyBackupPayload,
  type BackupManifest,
} from "@/lib/recovery/backup";

function parseRestoreArgs(argv: string[]) {
  const positionals = argv.filter((a) => !a.startsWith("--"));
  const dirArg = positionals[0];
  return {
    backupDir: dirArg ? path.resolve(dirArg) : "",
    dryRun: argv.includes("--dry-run"),
    confirm: argv.includes("--confirm"),
    drop: argv.includes("--drop"),
  };
}

function getAvailableKeyIds(): Set<string> {
  const ids = new Set<string>();
  ids.add((process.env.DATA_ENCRYPTION_KEY_ID || "k1").trim());
  const prev = process.env.DATA_ENCRYPTION_PREVIOUS_KEYS || "";
  for (const entry of prev.split(",")) {
    const [kid] = entry.split(":");
    if (kid?.trim()) ids.add(kid.trim());
  }
  return ids;
}

export async function runRestore(): Promise<void> {
  const args = parseRestoreArgs(process.argv.slice(2));
  if (!args.backupDir) {
    console.error(
      "Usage: npm run db:restore -- <backup-dir> [--dry-run | --confirm] [--drop]",
    );
    process.exit(1);
  }

  console.log("=========================================");
  console.log("   Commefy Database Snapshot Restore     ");
  console.log("=========================================");

  const manifestRaw = await readFile(path.join(args.backupDir, "manifest.json"), "utf8");
  const manifest = JSON.parse(manifestRaw) as BackupManifest;

  if (manifest.version !== BACKUP_SCHEMA_VERSION || !Array.isArray(manifest.collections)) {
    throw new Error(`Unsupported or corrupt backup manifest version: ${manifest.version}`);
  }

  console.log(`Manifest created: ${manifest.createdAt} (db: ${manifest.database}, keyId: ${manifest.keyId})`);

  const availableKeys = getAvailableKeyIds();
  if (!availableKeys.has(manifest.keyId)) {
    console.warn(
      `\n⚠ WARNING: Backup was encrypted with DATA_ENCRYPTION_KEY_ID="${manifest.keyId}", which is not in DATA_ENCRYPTION_KEY_ID or DATA_ENCRYPTION_PREVIOUS_KEYS.`,
    );
    console.warn("  Merchant payment keys & TOTP secrets will require the original key to decrypt.\n");
  }

  // Phase 1: Verify EVERY file checksum and EJSON payload before any DB write
  console.log("[1/3] Verifying SHA-256 checksums and EJSON payloads...");
  const parsedCollections: { name: string; docs: Record<string, unknown>[] }[] = [];

  for (const entry of manifest.collections) {
    if (path.basename(entry.file) !== entry.file) {
      throw new Error(`Unsafe filename in manifest: ${entry.file}`);
    }
    const payload = await readFile(path.join(args.backupDir, entry.file));
    if (!verifyBackupPayload(payload, entry.sha256)) {
      throw new Error(`Checksum verification FAILED for ${entry.file}. Aborting restore.`);
    }
    const docs = deserializeCollectionEjson(payload);
    if (docs.length !== entry.count) {
      throw new Error(
        `Document count mismatch in ${entry.file}: expected ${entry.count}, got ${docs.length}.`,
      );
    }
    parsedCollections.push({ name: entry.name, docs });
    console.log(`  ✓ Verified ${entry.name}: ${docs.length} docs`);
  }

  if (args.dryRun) {
    console.log("\nDry run complete. All checksums and payloads verified cleanly. No database changes made.\n");
    return;
  }

  if (!args.confirm) {
    console.error(
      "\nRefusing to write without --confirm. Re-run with --dry-run to inspect or --confirm to restore.\n",
    );
    process.exit(1);
  }

  // Phase 2: Restore documents safely
  console.log("\n[2/3] Restoring collections into MongoDB...");
  const db = await getDb();
  const BATCH_SIZE = 500;

  for (const colData of parsedCollections) {
    const col = db.collection<Document>(colData.name);
    if (args.drop) {
      await col.deleteMany({});
    }

    if (colData.docs.length === 0) {
      console.log(`  ✓ ${colData.name}: 0 docs (skipped)`);
      continue;
    }

    for (let i = 0; i < colData.docs.length; i += BATCH_SIZE) {
      const slice = colData.docs.slice(i, i + BATCH_SIZE);
      const ops: AnyBulkWriteOperation<Document>[] = slice.map((doc) => ({
        replaceOne: {
          filter: { _id: doc._id } as Document,
          replacement: doc as Document,
          upsert: true,
        },
      }));
      await col.bulkWrite(ops, { ordered: false });
    }
    console.log(`  ✓ Restored ${colData.name}: ${colData.docs.length} docs`);
  }

  // Phase 3: Re-apply indexes idempotently
  console.log("\n[3/3] Ensuring database indexes...");
  await ensureIndexes();
  console.log("✓ Indexes verified.\n");
}

if (process.argv[1] && process.argv[1].endsWith("db-restore.ts")) {
  runRestore()
    .then(async () => {
      await closeMongo();
      process.exit(0);
    })
    .catch(async (err) => {
      console.error("Database restore failed:", err);
      await closeMongo().catch(() => {});
      process.exit(1);
    });
}
