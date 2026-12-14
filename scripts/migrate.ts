import { checkDbHealth, closePool } from "../src/lib/db";
import { hasAnyOrgInPg, runMigrations, writeSnapshotToPg } from "../src/lib/pg-store";
import { readJsonFileIfPresent } from "../src/lib/store";
import { syncOrgRelationships } from "../src/lib/org-sync";
import { createCleanSnapshot } from "../src/lib/seed";

async function main() {
  console.log("==> Checking PostgreSQL connection...");
  const health = await checkDbHealth();
  if (!health.ok) {
    console.error("Database connection failed:", health.error);
    process.exitCode = 1;
    return;
  }
  console.log(`Connected to ${health.database} on ${health.host}:${health.port} (${health.version}, ${health.latencyMs}ms)`);

  console.log("==> Running non-destructive SQL migrations...");
  const applied = await runMigrations();
  if (applied.length) {
    console.log("Applied migrations:", applied.join(", "));
  } else {
    console.log("All migrations are already applied.");
  }

  const alreadyHasData = await hasAnyOrgInPg();
  if (alreadyHasData) {
    console.log("Existing PostgreSQL data detected — preserving all records (no overwrite).");
  } else {
    const existingJson = await readJsonFileIfPresent();
    if (existingJson) {
      console.log(`Importing existing data from data/aegis.json (${existingJson.people.length} people, ${existingJson.units.length} units, ${existingJson.audit.length} audit rows)...`);
      await writeSnapshotToPg(existingJson);
      console.log("Successfully migrated data/aegis.json into PostgreSQL (original JSON file preserved).");
    } else {
      console.log("Seeding clean Aegis workspace into PostgreSQL...");
      await writeSnapshotToPg(syncOrgRelationships(createCleanSnapshot()));
      console.log("Initial clean workspace complete.");
    }
  }
}

main()
  .catch((err) => {
    console.error("Migration error:", err);
    process.exitCode = 1;
  })
  .finally(() => closePool());
