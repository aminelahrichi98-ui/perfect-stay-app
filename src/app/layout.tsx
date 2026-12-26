import type { Metadata, Viewport } from "next";
import { Albert_Sans, Bricolage_Grotesque, Cormorant_Garamond, Figtree, Instrument_Sans, Libre_Caslon_Display } from "next/font/google";
import { SelecteurMarque } from "@/components/selecteur-marque";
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

/* Polices des deux directions à essayer (chargées seulement si une marque est choisie) */
const cedreTitre = Cormorant_Garamond({ subsets: ["latin"], weight: ["500", "600", "700"], variable: "--font-cedre-titre", display: "swap" });
const cedreCorps = Figtree({ subsets: ["latin"], variable: "--font-cedre-corps", display: "swap" });
const atlasTitre = Libre_Caslon_Display({ subsets: ["latin"], weight: "400", variable: "--font-atlas-titre", display: "swap", preload: false });
const atlasCorps = Albert_Sans({ subsets: ["latin"], variable: "--font-atlas-corps", display: "swap", preload: false });

/* Marque par défaut : Maison Cèdre (direction B). ?marque=atlas | actuelle permet de comparer (retenu dans le navigateur) */
const CHOIX_MARQUE = `(function(){try{var p=new URLSearchParams(location.search).get("marque");if(p==="cedre"||p==="atlas"||p==="actuelle")localStorage.setItem("ps_marque",p);var m=localStorage.getItem("ps_marque");if(m){document.documentElement.dataset.essai="1";if(m==="actuelle")delete document.documentElement.dataset.marque;else if(m==="cedre"||m==="atlas")document.documentElement.dataset.marque=m}}catch(e){}})()`;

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
    <html lang="fr" data-marque="cedre" suppressHydrationWarning className={`${titre.variable} ${corps.variable} ${cedreTitre.variable} ${cedreCorps.variable} ${atlasTitre.variable} ${atlasCorps.variable}`}>
      <head>
        <script dangerouslySetInnerHTML={{ __html: CHOIX_MARQUE }} />
      </head>
      <body>
        {children}
        <EnregistrerSw />
        <SelecteurMarque />
      </body>
    </html>
  );
}
