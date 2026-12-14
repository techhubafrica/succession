import type { Metadata } from "next";
import { FeaturesPageView } from "@/components/marketing/public-pages";

export const metadata: Metadata = { title: "Features" };

export default function Page() {
  return <FeaturesPageView />;
}
