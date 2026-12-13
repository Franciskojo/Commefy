import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { closeMongo, getDb } from "@/lib/db/client";
import {
  BACKUP_SCHEMA_VERSION,
  computeSha256,
  serializeCollectionEjson,
  type BackupCollectionManifest,
  type BackupManifest,
} from "@/lib/recovery/backup";

function parseOutDirArg(argv: string[]): string {
  const idx = argv.indexOf("--out");
  if (idx !== -1 && argv[idx + 1]) {
    return path.resolve(argv[idx + 1]);
  }
  const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
  return path.resolve(process.cwd(), "backups", `commefy-backup-${stamp}`);
}

export async function runBackup(): Promise<void> {
  const outDir = parseOutDirArg(process.argv.slice(2));
  await mkdir(outDir, { recursive: true });

  console.log("=========================================");
  console.log("   Commefy Database Snapshot Backup      ");
  console.log("=========================================");

  const db = await getDb();
  const colsInfo = await db.listCollections({}, { nameOnly: true }).toArray();
  const collectionNames = colsInfo
    .map((c) => c.name)
    .filter((name) => !name.startsWith("system."))
    .sort();

  const collectionManifests: BackupCollectionManifest[] = [];
  let totalDocs = 0;

  for (const name of collectionNames) {
    const docs = await db.collection(name).find({}).toArray();
    const gzPayload = serializeCollectionEjson(docs);
    const sha256 = computeSha256(gzPayload);
    const fileName = `${name}.ejson.gz`;

    await writeFile(path.join(outDir, fileName), gzPayload);

    collectionManifests.push({
      name,
      count: docs.length,
      file: fileName,
      sha256,
      bytes: gzPayload.length,
    });
    totalDocs += docs.length;
    console.log(`  ✓ ${name}: ${docs.length} docs (${gzPayload.length} bytes)`);
  }

  const manifest: BackupManifest = {
    version: BACKUP_SCHEMA_VERSION,
    service: "commefy",
    database: db.databaseName,
    createdAt: new Date().toISOString(),
    keyId: process.env.DATA_ENCRYPTION_KEY_ID || "k1",
    collections: collectionManifests,
  };

  await writeFile(
    path.join(outDir, "manifest.json"),
    JSON.stringify(manifest, null, 2),
    "utf8",
  );

  console.log(`\nBackup complete: ${totalDocs} documents across ${collectionManifests.length} collections.`);
  console.log(`Directory: ${outDir}`);
  console.log("Keep this directory alongside a secure offline copy of DATA_ENCRYPTION_KEY.\n");
}

if (process.argv[1] && process.argv[1].endsWith("db-backup.ts")) {
  runBackup()
    .then(async () => {
      await closeMongo();
      process.exit(0);
    })
    .catch(async (err) => {
      console.error("Database backup failed:", err);
      await closeMongo().catch(() => {});
      process.exit(1);
    });
}
