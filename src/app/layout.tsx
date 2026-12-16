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
  title: { default: "Aegis — succession, performance and leave", template: "%s · Aegis" },
  description: "One platform for every institution. Succession planning, performance and leave, with a human always in the loop.",
  manifest: "/manifest.json",
  applicationName: "Aegis",
  icons: {
    icon: "/brand/system-logo.jpg",
    apple: "/brand/system-logo.jpg",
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
