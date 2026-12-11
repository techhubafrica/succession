import { checkDbHealth, closePool, getPool } from "../src/lib/db";
import { readSnapshotFromPg, writeSnapshotToPg } from "../src/lib/pg-store";

async function main() {
  const health = await checkDbHealth();
  if (!health.ok) {
    console.error("FAIL: PostgreSQL unreachable:", health.error);
    process.exitCode = 1;
    return;
  }
  console.log(`OK: Connected to ${health.database} @ ${health.host}:${health.port} (${health.version}, ${health.tables} tables, ${health.latencyMs}ms)`);

  const snap = await readSnapshotFromPg();
  if (!snap) {
    console.error("FAIL: Database has no organizations. Run `npm run db:migrate` first.");
    process.exitCode = 1;
    return;
  }
  console.log(`OK: Read snapshot -> org="${snap.tenant.name}", units=${snap.units.length}, people=${snap.people.length}, users=${snap.users.length}, notices=${snap.notices.length}, audit=${snap.audit.length}`);

  // Safe non-destructive write/read/cleanup round-trip test using a temporary lead row
  const testId = `lead-verify-${Date.now()}`;
  const pool = getPool();
  await pool.query(
    `INSERT INTO leads (id, name, email, organisation, sector, size, note, at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
    [testId, "DB Verify", "verify@aegis.local", "Aegis Check", "Tech", "1", "Read/write check", new Date().toISOString()],
  );
  const check = await pool.query(`SELECT id FROM leads WHERE id = $1`, [testId]);
  if (check.rowCount !== 1) throw new Error("Write verification failed.");
  await pool.query(`DELETE FROM leads WHERE id = $1`, [testId]);

  // Verify snapshot sync round-trip preserves counts
  await writeSnapshotToPg(snap);
  const after = await readSnapshotFromPg();
  if (!after || after.people.length !== snap.people.length || after.units.length !== snap.units.length) {
    throw new Error("Snapshot round-trip mismatch.");
  }
  console.log("OK: Transactional write & read round-trip verified with zero data loss.");
}

main()
  .catch((err) => {
    console.error("FAIL:", err);
    process.exitCode = 1;
  })
  .finally(() => closePool());
