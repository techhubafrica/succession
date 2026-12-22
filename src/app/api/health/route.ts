import { NextResponse } from "next/server";
import { checkDbHealth } from "@/lib/db";

export const dynamic = "force-dynamic";

/**
 * Availability & Readiness health probe.
 * Strictly Confidentiality-safe: never exposes credentials, database hostnames, or user data.
 */
export async function GET() {
  try {
    const db = await checkDbHealth();
    const healthy = db.ok || db.engine === "json-fallback";
    return NextResponse.json(
      {
        ok: healthy,
        status: healthy ? "operational" : "degraded",
        storage: {
          engine: db.engine,
          connected: db.ok,
          latencyMs: db.latencyMs ?? null,
        },
        timestamp: new Date().toISOString(),
      },
      {
        status: healthy ? 200 : 503,
        headers: { "Cache-Control": "no-store, max-age=0" },
      },
    );
  } catch {
    return NextResponse.json(
      {
        ok: false,
        status: "degraded",
        timestamp: new Date().toISOString(),
      },
      {
        status: 503,
        headers: { "Cache-Control": "no-store, max-age=0" },
      },
    );
  }
}
