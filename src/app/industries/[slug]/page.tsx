import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PublicShell } from "@/components/marketing/chrome";
import { IndustryBody } from "@/components/marketing/industry-body";
import { SECTORS, sectorBySlug } from "@/lib/sectors";

export function generateStaticParams() {
  return SECTORS.map((sector) => ({ slug: sector.slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const sector = sectorBySlug(slug);
  return { title: sector ? `${sector.name} · Sector Pack` : "Sector" };
}

export default async function Page({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const sector = sectorBySlug(slug);
  if (!sector) notFound();
  return (
    <PublicShell>
      <IndustryBody sector={sector} />
    </PublicShell>
  );
}
