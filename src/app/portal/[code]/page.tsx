import { redirect } from "next/navigation";
import { readStore } from "@/lib/store";

export const dynamic = "force-dynamic";

export default async function PortalPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const snapshot = await readStore();
  const account = snapshot.users.find((user) => user.portalCode === code);
  if (!account) redirect("/login");
  redirect(`/login?portal=${encodeURIComponent(code)}&next=/app`);
}
