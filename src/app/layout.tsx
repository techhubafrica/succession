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
    default: "Workforce Development & Continuity — TechHubAfrica",
    template: "%s · Workforce Development & Continuity",
  },
  description:
    "Workforce Development & Continuity by TechHubAfrica. Succession planning, performance management, task tracking, and leave governance for every institution.",
  manifest: "/manifest.json",
  applicationName: "Workforce Development & Continuity",
  icons: {
    icon: BRAND_ICON_URL,
    apple: BRAND_ICON_URL,
  },
  openGraph: {
    type: "website",
    siteName: "Workforce Development & Continuity · TechHubAfrica",
    title: "Workforce Development & Continuity — TechHubAfrica",
    description:
      "Workforce Development & Continuity by TechHubAfrica. Succession planning, performance management, task tracking, and leave governance.",
    images: [
      {
        url: OG_IMAGE_URL,
        secureUrl: OG_IMAGE_URL,
        width: 1200,
        height: 630,
        type: "image/jpeg",
        alt: "Workforce Development & Continuity — TechHubAfrica",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "Workforce Development & Continuity — TechHubAfrica",
    description:
      "Workforce Development & Continuity by TechHubAfrica. Succession planning, performance management, task tracking, and leave governance.",
    images: [OG_IMAGE_URL],
  },
};

export const viewport: Viewport = {
  themeColor: "#0E7A40",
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
