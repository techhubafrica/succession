import { NextResponse } from "next/server";
import * as actionsMod from "@/lib/actions.server";
import * as suiteMod from "@/lib/suite-actions.server";
import * as mailMod from "@/lib/mail-actions.server";

export const dynamic = "force-dynamic";

type AnyFn = (...args: unknown[]) => Promise<unknown>;

function toFnRegistry(mod: Record<string, unknown>): Record<string, AnyFn> {
  const out: Record<string, AnyFn> = Object.create(null);
  for (const [key, val] of Object.entries(mod)) {
    if (typeof val === "function") {
      out[key] = val as AnyFn;
    }
  }
  return out;
}

const REGISTRIES: Record<string, Record<string, AnyFn>> = {
  actions: toFnRegistry(actionsMod),
  suite: toFnRegistry(suiteMod),
  mail: toFnRegistry(mailMod),
};

function hydrateArg(value: unknown): unknown {
  if (
    value &&
    typeof value === "object" &&
    "__formData" in value &&
    Array.isArray((value as { __formData?: unknown }).__formData)
  ) {
    const fd = new FormData();
    for (const pair of (value as { __formData: unknown[] }).__formData) {
      if (Array.isArray(pair) && pair.length >= 2) {
        fd.append(String(pair[0]), String(pair[1] ?? ""));
      }
    }
    return fd;
  }
  return value;
}

export async function POST(request: Request) {
  const headers = { "Cache-Control": "no-store, private, max-age=0" };
  try {
    const body = (await request.json().catch(() => null)) as {
      scope?: unknown;
      fn?: unknown;
      args?: unknown;
    } | null;

    if (!body || typeof body !== "object") {
      return NextResponse.json({ __rpcError: "Invalid request payload." }, { status: 400, headers });
    }

    const scope = String(body.scope ?? "");
    const fnName = String(body.fn ?? "");
    const registry = Object.prototype.hasOwnProperty.call(REGISTRIES, scope)
      ? REGISTRIES[scope]
      : undefined;

    if (!registry || !Object.prototype.hasOwnProperty.call(registry, fnName)) {
      return NextResponse.json({ __rpcError: "Unknown action requested." }, { status: 404, headers });
    }

    const rawArgs = Array.isArray(body.args) ? body.args : [];
    const args = rawArgs.map(hydrateArg);
    const result = await registry[fnName](...args);

    return NextResponse.json({ __rpcResult: result }, { status: 200, headers });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Action could not be completed.";
    const status = /sign in required|session is closed|removed or closed|expired|awaiting approval|declined/i.test(message) ? 401 : 200;
    return NextResponse.json({ __rpcError: message }, { status, headers });
  }
}
