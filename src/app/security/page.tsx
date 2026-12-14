import type { Metadata } from "next";
import { SecurityPageView } from "@/components/marketing/public-pages";

export const metadata: Metadata = { title: "Security" };

export default function Page() {
  return <SecurityPageView />;
}
