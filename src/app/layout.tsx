import type { Metadata, Viewport } from "next";
import { Bricolage_Grotesque, Cormorant_Garamond, Figtree, Instrument_Sans } from "next/font/google";
import { EnregistrerSw } from "@/components/enregistrer-sw";
import "./globals.css";

const titre = Bricolage_Grotesque({
  subsets: ["latin"],
  variable: "--font-titre",
  display: "swap",
});

const corps = Instrument_Sans({
  subsets: ["latin"],
  variable: "--font-corps",
  display: "swap",
});

/* Polices de l'identité Maison Cèdre (titres et texte) */
const cedreTitre = Cormorant_Garamond({ subsets: ["latin"], weight: ["500", "600", "700"], variable: "--font-cedre-titre", display: "swap" });
const cedreCorps = Figtree({ subsets: ["latin"], variable: "--font-cedre-corps", display: "swap" });

export const metadata: Metadata = {
  title: { default: "Perfect Stay", template: "%s · Perfect Stay" },
  description: "Application de gestion de Perfect Stay Conciergerie.",
  applicationName: "Perfect Stay",
  appleWebApp: { capable: true, title: "Perfect Stay", statusBarStyle: "black-translucent" },
  icons: { icon: "/icons/icon-192.png", apple: "/icons/apple-touch-icon.png" },
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  themeColor: "#2b1727",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="fr" data-marque="cedre" suppressHydrationWarning className={`${titre.variable} ${corps.variable} ${cedreTitre.variable} ${cedreCorps.variable}`}>
      <head>
      </head>
      <body>
        {children}
        <EnregistrerSw />
      </body>
    </html>
  );
}
