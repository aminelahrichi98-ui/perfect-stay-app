/*
  Test de lecture automatique : un petit PDF de démonstration (généré ici, jamais enregistré) est lu par le
  fournisseur d'IA configuré, puis les valeurs obtenues sont comparées à celles écrites dans le PDF.
  Il vérifie d'un coup la clé, le crédit, le modèle, la lecture d'un PDF, le format de réponse et la conversion
  des nombres, et que l'IA n'invente rien (valeur centrale, mois, annonces absents du PDF).
*/
import { PDFDocument, StandardFonts } from "pdf-lib";
import { normaliserExtraction } from "../extraction.ts";
import type { FournisseurExtraction } from "./fournisseur.ts";

export const LIGNES_PDF_TEST = [
  "PriceLabs - Market Dashboard (TEST DE CONNEXION)",
  "Country: Morocco    City: Casablanca    Neighborhood: Test",
  "Property type: Apartment    Bedrooms: 1    Currency: MAD",
  "Period: 01/11/2025 - 31/10/2026 (last 12 months)",
  "Revenue range (low): 139 076 MAD",
  "Revenue range (high): 174 509 MAD",
  "Average daily rate: 620 MAD",
  "Occupancy: 68 %",
];

export async function pdfDeTest(): Promise<Buffer> {
  const doc = await PDFDocument.create();
  const police = await doc.embedFont(StandardFonts.Helvetica);
  const page = doc.addPage([595, 842]);
  LIGNES_PDF_TEST.forEach((ligne, i) => page.drawText(ligne, { x: 50, y: 780 - i * 28, size: i === 0 ? 16 : 13, font: police }));
  return Buffer.from(await doc.save());
}

export type ResultatTestLecture =
  | { ok: true; secondes: number; modele: string; repli: boolean; repliIndisponible: boolean; lu: { bas: number | null; haut: number | null; occupation: number | null; adr: number | null; devise: string | null } }
  | { ok: false; etape: "configuration" | "appel" | "controle"; erreur: string; detail?: string; ecarts?: string[]; secondes: number };

export async function testerLecture(fournisseur: FournisseurExtraction, maintenant: () => number = Date.now): Promise<ResultatTestLecture> {
  const debut = maintenant();
  const secondes = () => Math.round((maintenant() - debut) / 100) / 10;
  const pdf = await pdfDeTest();
  const r = await fournisseur.extraire([{ numero: 1, type: "application/pdf", donnees: pdf, pages: 1 }]);
  if (!r.ok) return { ok: false, etape: "appel", erreur: r.erreur, detail: r.detail, secondes: secondes() };

  const d = normaliserExtraction(r.extraction, 1);
  const m = d.metriques;
  const lu = { bas: m.revenu_annuel_bas, haut: m.revenu_annuel_haut, occupation: m.occupation, adr: m.adr, devise: d.devise };
  const ecarts: string[] = [];
  const attendu = (nom: string, obtenu: number | string | null, voulu: number | string) => obtenu !== voulu && ecarts.push(`${nom} : lu ${obtenu ?? "rien"}, attendu ${voulu}`);
  attendu("Revenu annuel bas", lu.bas, 139076);
  attendu("Revenu annuel haut", lu.haut, 174509);
  attendu("Prix moyen par nuit", lu.adr, 620);
  attendu("Taux d'occupation", lu.occupation, 68);
  attendu("Devise", lu.devise, "MAD");
  // Rien d'inventé : ces informations ne figurent pas dans le PDF
  if (m.revenu_annuel_central !== null) ecarts.push(`Valeur centrale inventée (${m.revenu_annuel_central}) : elle n'est pas dans le PDF`);
  if (d.mensuels.length) ecarts.push(`${d.mensuels.length} revenu(s) mensuel(s) inventé(s) : aucun n'est dans le PDF`);
  if (d.comparables.length) ecarts.push(`${d.comparables.length} annonce(s) comparable(s) inventée(s) : aucune n'est dans le PDF`);
  if (ecarts.length) return { ok: false, etape: "controle", erreur: "L'IA répond, mais la lecture du PDF de test n'est pas fidèle.", ecarts, secondes: secondes() };
  return { ok: true, secondes: secondes(), modele: r.modele, repli: r.repli, repliIndisponible: Boolean(r.repliIndisponible), lu };
}
