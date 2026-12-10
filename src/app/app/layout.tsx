import { redirect } from "next/navigation";
import { Shell } from "@/components/workspace/shell";
import { WorkspaceProvider } from "@/components/workspace/state";
import { redactForPlatform } from "@/lib/suite";
import { clearSession, getSession } from "@/lib/session";
import { readStore } from "@/lib/store";

export const dynamic = "force-dynamic";

export default async function Layout({ children }: { children: React.ReactNode }) {
  const session = await getSession();
  if (!session) redirect("/login");
  const stored = await readStore();
  const signedIn = stored.users.find((user) => user.id === session.id);
  if (session.role === "super_admin" && signedIn?.platformRole !== "super_admin") {
    await clearSession();
    redirect("/login/platform");
  }
  const snapshot = session.role === "super_admin" ? redactForPlatform(stored) : stored;
  const account = snapshot.users.find((user) => user.id === session.id);
  const linked = snapshot.people.find((person) => person.id === session.personId);
  if (account?.blocked || linked?.status === "separated") {
    await clearSession();
    redirect("/login?closed=1");
  }
  return (
    <WorkspaceProvider snapshot={snapshot} user={session}>
      <Shell>{children}</Shell>
    </WorkspaceProvider>
  );
}
