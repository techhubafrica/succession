import type { Metadata } from "next";
import { Article } from "@/components/marketing/article";

export const metadata: Metadata = { title: "Security" };

export default function Page() {
  return (
    <Article kicker="Security" title="Scoped, signed, and append-only.">
      <p>Roles are a matrix of resource and action. The interface hides what you cannot do, and the server action checks again. Supervisors see their reports. Employees see themselves. Flight-risk style notes stay with HR and managers.</p>
      <p>Sign-in locks for ten minutes after five failures. Sessions are HMAC-signed cookies. Audit rows are hash-chained to the previous row, so a quiet edit in the middle breaks the chain. Logos that are SVG files are refused.</p>
      <p>This build is a local demo store, not a production tenancy boundary. The architecture expects Postgres row-level security before any second institution shares a database.</p>
    </Article>
  );
}
