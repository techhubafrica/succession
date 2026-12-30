import { NextResponse } from "next/server";
import { readPaymentConfig } from "@/lib/payment-store";
import { readStore } from "@/lib/store";
import { resolvePlatformConfig } from "@/lib/suite";
import { DEFAULT_PUBLIC_CONTACT, DEFAULT_PUBLIC_CONTENT, DEFAULT_SOCIAL_LINKS } from "@/lib/social";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const [snapshot, paymentCfg] = await Promise.all([readStore(), readPaymentConfig()]);
    const cfg = resolvePlatformConfig(snapshot.platformConfig);
    const showPlansOnPublicSite =
      paymentCfg.showPlansOnPublicSite !== false &&
      paymentCfg.plans.some((p) => !p.hiddenFromPublic);
    return NextResponse.json(
      {
        contact: cfg.publicContact,
        socialLinks: cfg.socialLinks.filter((item) => item.enabled !== false),
        content: cfg.publicContent,
        showPlansOnPublicSite,
      },
      {
        headers: {
          "Cache-Control": "no-store, max-age=0",
        },
      },
    );
  } catch {
    return NextResponse.json(
      {
        contact: DEFAULT_PUBLIC_CONTACT,
        socialLinks: DEFAULT_SOCIAL_LINKS,
        content: DEFAULT_PUBLIC_CONTENT,
        showPlansOnPublicSite: true,
      },
      {
        headers: {
          "Cache-Control": "no-store, max-age=0",
        },
      },
    );
  }
}
