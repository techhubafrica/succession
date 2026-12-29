"use client";

type SerializedFormData = {
  __formData: [string, string][];
};

function serializeArg(value: unknown): unknown {
  if (typeof FormData !== "undefined" && value instanceof FormData) {
    const entries: [string, string][] = [];
    value.forEach((v, k) => {
      entries.push([k, typeof v === "string" ? v : v.name]);
    });
    return { __formData: entries } satisfies SerializedFormData;
  }
  return value;
}

export async function callRpc<T>(
  scope: "actions" | "suite" | "mail",
  fn: string,
  args: unknown[],
): Promise<T> {
  try {
    const surface =
      typeof window !== "undefined" &&
      (window.location.pathname.startsWith("/app/platform") ||
        window.location.pathname === "/admin" ||
        window.location.pathname.startsWith("/login/platform"))
        ? "platform"
        : "workspace";
    const res = await fetch("/api/rpc", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
        "x-aegis-surface": surface,
      },
      credentials: "same-origin",
      cache: "no-store",
      body: JSON.stringify({
        scope,
        fn,
        args: args.map(serializeArg),
      }),
    });

    const contentType = res.headers.get("content-type") ?? "";
    if (!contentType.includes("application/json")) {
      return {
        ok: false,
        error:
          res.status === 401
            ? "Your session expired. Please sign in again."
            : res.status === 403
              ? "Access denied by server security policy. Please refresh and try again."
              : `Server returned HTTP ${res.status}. Please try again.`,
      } as T;
    }

    const payload = (await res.json().catch(() => null)) as
      | { __rpcResult?: T; __rpcError?: string; ok?: boolean; error?: string }
      | null;

    if (!payload) {
      return { ok: false, error: "Could not read response from server. Please try again." } as T;
    }
    if (typeof payload.__rpcError === "string" && payload.__rpcError) {
      return { ok: false, error: payload.__rpcError } as T;
    }
    if ("__rpcResult" in payload) {
      return payload.__rpcResult as T;
    }
    return payload as unknown as T;
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Network error while contacting server. Please try again.",
    } as T;
  }
}
