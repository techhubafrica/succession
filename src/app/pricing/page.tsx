import type { Metadata } from "next";
import { PricingPageView } from "@/components/marketing/public-pages";

export const metadata: Metadata = { title: "Pricing" };

export default function Page() {
  return <PricingPageView />;
}
