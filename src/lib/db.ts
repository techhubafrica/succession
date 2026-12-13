import fs from "fs";
import path from "path";
import { Pool, type PoolClient } from "pg";

if (typeof window !== "undefined") {
  throw new Error("src/lib/db.ts must never be imported in browser/client code.");
}

function loadEnvLocalIfNeeded() {
  if (process.env.DATABASE_URL || process.env.PGDATABASE) return;
  const envPath = path.join(process.cwd(), ".env.local");
  if (!fs.existsSync(envPath)) return;
  const lines = fs.readFileSync(envPath, "utf8").split(/\r?\n/);
  for (const raw of lines) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const eq = line.indexOf("=");
    if (eq <= 0) continue;
    const key = line.slice(0, eq).trim();
    const val = line.slice(eq + 1).trim().replace(/^["']|["']$/g, "");
    if (!(key in process.env)) process.env[key] = val;
  }
}

loadEnvLocalIfNeeded();

declare global {
  var __aegisPgPool: Pool | undefined;
}

export function isDatabaseConfigured(): boolean {
  loadEnvLocalIfNeeded();
  return Boolean(process.env.DATABASE_URL || (process.env.PGDATABASE && process.env.PGUSER));
}

export function getPool(): Pool {
  loadEnvLocalIfNeeded();
  if (!globalThis.__aegisPgPool) {
    const conn = process.env.DATABASE_URL ?? "";
    const autoSsl =
      process.env.PG_SSL === "true" ||
      (process.env.PG_SSL !== "false" &&
        (Boolean(process.env.VERCEL) ||
          /sslmode=(require|verify|prefer)|neon\.tech|supabase\.co|supabase\.com|vercel-storage\.com|railway\.app|render\.com/i.test(conn)));
    const defaultMax = process.env.VERCEL ? 5 : 10;
    const config = process.env.DATABASE_URL
      ? {
          connectionString: process.env.DATABASE_URL,
          max: Number(process.env.PG_POOL_MAX ?? defaultMax),
          idleTimeoutMillis: Number(process.env.PG_IDLE_TIMEOUT_MS ?? 30000),
          connectionTimeoutMillis: Number(process.env.PG_CONNECT_TIMEOUT_MS ?? 10000),
          ssl: autoSsl ? { rejectUnauthorized: false } : false,
        }
      : {
          host: process.env.PGHOST ?? "127.0.0.1",
          port: Number(process.env.PGPORT ?? 5435),
          database: process.env.PGDATABASE ?? "aegis",
          user: process.env.PGUSER ?? "aegis_app",
          password: process.env.PGPASSWORD ?? "",
          max: Number(process.env.PG_POOL_MAX ?? defaultMax),
          idleTimeoutMillis: Number(process.env.PG_IDLE_TIMEOUT_MS ?? 30000),
          connectionTimeoutMillis: Number(process.env.PG_CONNECT_TIMEOUT_MS ?? 10000),
          ssl: autoSsl ? { rejectUnauthorized: false } : false,
        };

    globalThis.__aegisPgPool = new Pool(config);
    globalThis.__aegisPgPool.on("error", (err) => {
      console.error("[aegis-db] Unexpected PostgreSQL pool error:", err.message);
    });
  }
  return globalThis.__aegisPgPool;
}

export async function withTransaction<T>(fn: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await getPool().connect();
  try {
    await client.query("BEGIN");
    const result = await fn(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}

export type DbHealth = {
  ok: boolean;
  engine: "postgresql" | "json-fallback";
  latencyMs: number;
  database?: string;
  host?: string;
  port?: number;
  version?: string;
  tables?: number;
  error?: string;
};

export async function checkDbHealth(): Promise<DbHealth> {
  if (!isDatabaseConfigured()) {
    return { ok: false, engine: "json-fallback", latencyMs: 0, error: "DATABASE_URL is not configured." };
  }
  const start = Date.now();
  try {
    const pool = getPool();
    const res = await pool.query<{
      db: string;
      port: number;
      ver: string;
      tables: string;
    }>(`
      SELECT
        current_database() AS db,
        inet_server_port() AS port,
        split_part(version(), ' ', 1) || ' ' || split_part(version(), ' ', 2) AS ver,
        (SELECT count(*)::text FROM information_schema.tables WHERE table_schema = 'public') AS tables
    `);
    const row = res.rows[0];
    return {
      ok: true,
      engine: "postgresql",
      latencyMs: Date.now() - start,
      database: row?.db,
      host: process.env.PGHOST ?? "127.0.0.1",
      port: Number(row?.port ?? process.env.PGPORT ?? 5435),
      version: row?.ver,
      tables: Number(row?.tables ?? 0),
    };
  } catch (error) {
    return {
      ok: false,
      engine: "postgresql",
      latencyMs: Date.now() - start,
      error: error instanceof Error ? error.message : "Database unreachable",
    };
  }
}

export async function closePool() {
  if (globalThis.__aegisPgPool) {
    await globalThis.__aegisPgPool.end();
    globalThis.__aegisPgPool = undefined;
  }
}
