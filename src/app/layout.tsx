import type { Metadata, Viewport } from "next";
import { Fraunces, IBM_Plex_Sans, Literata, Nunito, Outfit, Plus_Jakarta_Sans, Space_Grotesk, Syne } from "next/font/google";
import { SiteLoaders } from "@/components/site-loaders";
import "./globals.css";

const syne = Syne({ subsets: ["latin"], variable: "--font-syne" });
const outfit = Outfit({ subsets: ["latin"], variable: "--font-outfit" });
const nunito = Nunito({ subsets: ["latin"], variable: "--font-nunito" });
const fraunces = Fraunces({ subsets: ["latin"], variable: "--font-fraunces" });
const jakarta = Plus_Jakarta_Sans({ subsets: ["latin"], variable: "--font-jakarta" });
const grotesk = Space_Grotesk({ subsets: ["latin"], variable: "--font-grotesk" });
const plex = IBM_Plex_Sans({ subsets: ["latin"], weight: ["400", "500", "600", "700"], variable: "--font-plex" });
const literata = Literata({ subsets: ["latin"], variable: "--font-literata" });

export const metadata: Metadata = {
  metadataBase: new URL("https://succession.techhubafrica.org"),
  title: {
    default: "Aegis by TechHubAfrica — Succession, Performance & Leave",
    template: "%s · TechHubAfrica",
  },
  description:
    "One platform for every institution by TechHubAfrica. Succession planning, performance management, task tracking, and leave governance.",
  manifest: "/manifest.json",
  applicationName: "Aegis by TechHubAfrica",
  icons: {
    icon: "/brand/techhubafrica-icon.jpg",
    apple: "/brand/techhubafrica-icon.jpg",
  },
  openGraph: {
    type: "website",
    siteName: "TechHubAfrica",
    title: "Aegis by TechHubAfrica — Succession, Performance & Leave",
    description:
      "One platform for every institution by TechHubAfrica. Succession planning, performance management, task tracking, and leave governance.",
    images: [
      {
        url: "/brand/og-techhubafrica.jpg",
        width: 1200,
        height: 630,
        alt: "TechHubAfrica — Aegis Succession, Performance & Leave Platform",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "Aegis by TechHubAfrica — Succession, Performance & Leave",
    description:
      "One platform for every institution by TechHubAfrica. Succession planning, performance management, task tracking, and leave governance.",
    images: ["/brand/og-techhubafrica.jpg"],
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
      <body className={`${syne.variable} ${outfit.variable} ${nunito.variable} ${fraunces.variable} ${jakarta.variable} ${grotesk.variable} ${plex.variable} ${literata.variable} antialiased`}>
        <SiteLoaders />
        {children}
      </body>
    </html>
  );
}
