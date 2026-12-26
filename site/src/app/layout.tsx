import type { Metadata, Viewport } from "next";
import { Albert_Sans, Cormorant_Garamond, Figtree, Instrument_Serif, Libre_Caslon_Display, Manrope } from "next/font/google";
import { SelecteurMarque } from "@/components/selecteur-marque";
import "./globals.css";

const titre = Instrument_Serif({ subsets: ["latin"], weight: "400", style: ["normal", "italic"], variable: "--font-titre", display: "swap" });
const corps = Manrope({ subsets: ["latin"], variable: "--font-corps", display: "swap" });

/* Polices des deux directions à essayer (chargées seulement si une marque est choisie) */
const cedreTitre = Cormorant_Garamond({ subsets: ["latin"], weight: ["500", "600"], style: ["normal", "italic"], variable: "--font-cedre-titre", display: "swap" });
const cedreCorps = Figtree({ subsets: ["latin"], variable: "--font-cedre-corps", display: "swap" });
const atlasTitre = Libre_Caslon_Display({ subsets: ["latin"], weight: "400", variable: "--font-atlas-titre", display: "swap", preload: false });
const atlasCorps = Albert_Sans({ subsets: ["latin"], variable: "--font-atlas-corps", display: "swap", preload: false });

/** Thème affiché par défaut : "clair" (fond blanc) ou "sombre" (fond anthracite). */
const THEME_PAR_DEFAUT: "clair" | "sombre" = "clair";
/* Pour comparer sans rien modifier : ajouter ?theme=sombre ou ?theme=clair à l'adresse (retenu le temps de la visite). */
const CHOIX_THEME = `(function(){try{var p=new URLSearchParams(location.search).get("theme");if(p==="sombre"||p==="clair")sessionStorage.setItem("ps_theme",p);var t=sessionStorage.getItem("ps_theme");if(t==="sombre"||t==="clair")document.documentElement.dataset.theme=t}catch(e){}})()`;

/* Marque par défaut : Maison Cèdre (direction B). ?marque=atlas | actuelle permet de comparer (retenu dans le navigateur) */
const CHOIX_MARQUE = `(function(){try{var p=new URLSearchParams(location.search).get("marque");if(p==="cedre"||p==="atlas"||p==="actuelle")localStorage.setItem("ps_marque",p);var m=localStorage.getItem("ps_marque");if(m){document.documentElement.dataset.essai="1";if(m==="actuelle")delete document.documentElement.dataset.marque;else if(m==="cedre"||m==="atlas")document.documentElement.dataset.marque=m}}catch(e){}})()`;

const URL_SITE = process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000";

export const metadata: Metadata = {
  metadataBase: new URL(URL_SITE),
  title: { default: "Perfect Stay · La location courte durée, version investisseur", template: "%s · Perfect Stay" },
  description:
    "Gestion locative courte durée à Casablanca : stratégie, opérations, contrôle qualité et reporting propriétaire. Estimez le potentiel de votre appartement.",
  keywords: ["gestion locative Casablanca", "conciergerie Airbnb Casablanca", "location courte durée Maroc", "gestion appartement investisseur"],
  openGraph: {
    type: "website",
    locale: "fr_MA",
    siteName: "Perfect Stay",
    title: "Perfect Stay · La location courte durée, version investisseur",
    description: "Vous restez investisseur. Nous pilotons l'exploitation.",
  },
  twitter: { card: "summary_large_image" },
  // Prototype : pas d'indexation tant que le site n'est pas validé et mis en ligne
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  themeColor: THEME_PAR_DEFAUT === "clair" ? "#ffffff" : "#111315",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="fr" data-marque="cedre" data-theme={THEME_PAR_DEFAUT} suppressHydrationWarning className={`${titre.variable} ${corps.variable} ${cedreTitre.variable} ${cedreCorps.variable} ${atlasTitre.variable} ${atlasCorps.variable}`}>
      <head>
        <script dangerouslySetInnerHTML={{ __html: CHOIX_THEME }} />
        <script dangerouslySetInnerHTML={{ __html: CHOIX_MARQUE }} />
      </head>
      <body>
        {children}
        <SelecteurMarque />
      </body>
    </html>
  );
}
