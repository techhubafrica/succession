import { writeFile } from "fs/promises";
import path from "path";
import { closePool, getPool, isDatabaseConfigured } from "../src/lib/db";
import { syncOrgRelationships } from "../src/lib/org-sync";
import { ensurePgReady, writeSnapshotToPg } from "../src/lib/pg-store";
import { createCleanSnapshot } from "../src/lib/seed";

async function main() {
  const clean = syncOrgRelationships(createCleanSnapshot());
  const jsonPath = path.join(process.cwd(), "data", "aegis.json");
  await writeFile(jsonPath, JSON.stringify(clean, null, 2));
  console.log("Cleared mock data in data/aegis.json");

  if (isDatabaseConfigured()) {
    try {
      await ensurePgReady();
      // Also clear pre-seeded mock audit logs before writing the clean snapshot
      await getPool().query(`DELETE FROM audit_entries`);
      await writeSnapshotToPg(clean);
      console.log("Cleared mock data and applied migrations in PostgreSQL database");
    } catch (err) {
      console.warn("PostgreSQL update skipped:", err instanceof Error ? err.message : err);
    } finally {
      await closePool();
    }
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
