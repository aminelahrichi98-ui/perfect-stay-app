/*
  Sources acceptées pour la base marché : captures d'écran (PNG, JPEG, WEBP) et rapports PDF exportés de PriceLabs.
  Le format est reconnu d'après le contenu réel du fichier (signature), jamais d'après son nom ou son extension.
*/

export const TYPES_IMAGE = ["image/png", "image/jpeg", "image/webp"] as const;
export const TYPES_SOURCE = [...TYPES_IMAGE, "application/pdf"] as const;
export type TypeImage = (typeof TYPES_IMAGE)[number];
export type TypeSource = (typeof TYPES_SOURCE)[number];

export const TAILLE_MAX_SOURCE = 15 * 1024 * 1024; // par fichier
export const MAX_SOURCES = 10; // par import
export const MAX_PAGES_PDF = 30; // par PDF
/** Limites d'un envoi au service d'IA (taille de la requête et nombre de pages). */
export const TAILLE_MAX_ENVOI_IA = 24 * 1024 * 1024;
export const PAGES_MAX_ENVOI_IA = 100;

const commencePar = (b: Uint8Array, octets: number[], decalage = 0) => octets.every((o, i) => b[decalage + i] === o);

export function formatDepuisOctets(b: Uint8Array): TypeSource | null {
  if (b.length < 12) return null;
  if (commencePar(b, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return "image/png";
  if (commencePar(b, [0xff, 0xd8, 0xff])) return "image/jpeg";
  if (commencePar(b, [0x52, 0x49, 0x46, 0x46]) && commencePar(b, [0x57, 0x45, 0x42, 0x50], 8)) return "image/webp";
  // « %PDF- » au début du fichier (tolère quelques octets parasites, comme le font les lecteurs PDF)
  const debut = new TextDecoder("latin1").decode(b.subarray(0, 1024));
  if (debut.indexOf("%PDF-") !== -1) return "application/pdf";
  return null;
}

export const estPdf = (type: string) => type === "application/pdf";
export const estImage = (type: string): type is TypeImage => (TYPES_IMAGE as readonly string[]).includes(type);
export const libelleSource = (type: string) => (estPdf(type) ? "rapport PDF" : "capture");
