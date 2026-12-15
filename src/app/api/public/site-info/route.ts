import { NextResponse } from "next/server";
import { readStore } from "@/lib/store";
import { resolvePlatformConfig } from "@/lib/suite";
import { DEFAULT_PUBLIC_CONTACT, DEFAULT_SOCIAL_LINKS } from "@/lib/social";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const snapshot = await readStore();
    const cfg = resolvePlatformConfig(snapshot.platformConfig);
    return NextResponse.json(
      {
        contact: cfg.publicContact,
        socialLinks: cfg.socialLinks.filter((item) => item.enabled !== false),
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
      },
      {
        headers: {
          "Cache-Control": "no-store, max-age=0",
        },
      },
    );
  }
}
