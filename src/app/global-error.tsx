"use client";

export default function GlobalError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <html lang="en">
      <body style={{ fontFamily: "system-ui, -apple-system, sans-serif", margin: 0, padding: "48px 16px", background: "#0b1120", color: "#f8fafc", textAlign: "center" }}>
        <div style={{ maxWidth: 440, margin: "0 auto", padding: 32, borderRadius: 20, border: "1px solid rgba(148,163,184,0.25)", background: "#111827" }}>
          <h1 style={{ fontSize: 22, margin: "0 0 10px" }}>TechHubAfrica · Temporary Error</h1>
          <p style={{ fontSize: 14, color: "#94a3b8", margin: "0 0 24px" }}>
            An unexpected error interrupted this page. Please reload or try again.
          </p>
          <button
            type="button"
            onClick={() => reset()}
            style={{ background: "#D76909", color: "#fff", border: "none", borderRadius: 12, padding: "10px 20px", fontWeight: 600, cursor: "pointer" }}
          >
            Reload Page
          </button>
        </div>
      </body>
    </html>
  );
}

