import type { Metadata, Viewport } from "next";
import { Epilogue, Fraunces, IBM_Plex_Sans, Literata, Nunito, Outfit, Plus_Jakarta_Sans, Space_Grotesk, Syne, Urbanist } from "next/font/google";
import { SiteLoaders } from "@/components/site-loaders";
import "./globals.css";

const urbanist = Urbanist({ subsets: ["latin"], weight: ["300", "400", "500", "600", "700", "800", "900"], variable: "--font-urbanist" });
const epilogue = Epilogue({ subsets: ["latin"], weight: ["300", "400", "500", "600"], variable: "--font-epilogue" });
const syne = Syne({ subsets: ["latin"], variable: "--font-syne" });
const outfit = Outfit({ subsets: ["latin"], variable: "--font-outfit" });
const nunito = Nunito({ subsets: ["latin"], variable: "--font-nunito" });
const fraunces = Fraunces({ subsets: ["latin"], variable: "--font-fraunces" });
const jakarta = Plus_Jakarta_Sans({ subsets: ["latin"], variable: "--font-jakarta" });
const grotesk = Space_Grotesk({ subsets: ["latin"], variable: "--font-grotesk" });
const plex = IBM_Plex_Sans({ subsets: ["latin"], weight: ["400", "500", "600", "700"], variable: "--font-plex" });
const literata = Literata({ subsets: ["latin"], variable: "--font-literata" });

import { BRAND_ICON_URL, OG_IMAGE_URL, SITE_URL } from "@/lib/seo";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: "TechHubAfrica — Aegis Succession, Performance & Leave",
    template: "%s · TechHubAfrica",
  },
  description:
    "One platform for every institution by TechHubAfrica. Succession planning, performance management, task tracking, and leave governance.",
  manifest: "/manifest.json",
  applicationName: "TechHubAfrica",
  icons: {
    icon: BRAND_ICON_URL,
    apple: BRAND_ICON_URL,
  },
  openGraph: {
    type: "website",
    siteName: "TechHubAfrica",
    title: "TechHubAfrica — Succession, Performance & Leave Platform",
    description:
      "One platform for every institution by TechHubAfrica. Succession planning, performance management, task tracking, and leave governance.",
    images: [
      {
        url: OG_IMAGE_URL,
        secureUrl: OG_IMAGE_URL,
        width: 1200,
        height: 630,
        type: "image/jpeg",
        alt: "TechHubAfrica — Succession, Performance & Leave Platform",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "TechHubAfrica — Succession, Performance & Leave Platform",
    description:
      "One platform for every institution by TechHubAfrica. Succession planning, performance management, task tracking, and leave governance.",
    images: [OG_IMAGE_URL],
  },
};

export const viewport: Viewport = {
  themeColor: "#D76909",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body className={`${urbanist.variable} ${epilogue.variable} ${syne.variable} ${outfit.variable} ${nunito.variable} ${fraunces.variable} ${jakarta.variable} ${grotesk.variable} ${plex.variable} ${literata.variable} antialiased`}>
        <SiteLoaders />
        {children}
      </body>
    </html>
  );
}
