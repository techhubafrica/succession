import type { Metadata } from "next";
import { AiPageView } from "@/components/marketing/public-pages";

export const metadata: Metadata = { title: "AutoPilot AI" };

export default function Page() {
  return <AiPageView />;
}
