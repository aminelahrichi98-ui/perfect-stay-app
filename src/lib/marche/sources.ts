import "server-only";
import { PDFDocument } from "pdf-lib";
import sharp from "sharp";
import { formatDepuisOctets, MAX_PAGES_PDF, TAILLE_MAX_SOURCE, type TypeImage, type TypeSource } from "./fichiers";

const COTE_MAX = 2000; // assez pour lire les petits chiffres, sans alourdir inutilement la requête
const POIDS_MAX_IMAGE_IA = 4.5 * 1024 * 1024;
const FORMATS_SHARP: Record<string, TypeImage> = { png: "image/png", jpeg: "image/jpeg", webp: "image/webp" };

export type SourceVerifiee = { type: TypeSource; pages: number };

/**
 * Le fichier est-il vraiment une image fixe PNG/JPEG/WEBP ou un PDF lisible (non protégé, pages limitées) ?
 * Contrôle fait sur le contenu, jamais sur le nom ni sur le type annoncé par le navigateur.
 */
export async function verifierSource(contenu: Buffer): Promise<SourceVerifiee | { erreur: string }> {
  if (!contenu.length || contenu.length > TAILLE_MAX_SOURCE) return { erreur: "Fichier vide ou trop lourd (15 Mo au maximum)." };
  const format = formatDepuisOctets(contenu);
  if (!format) return { erreur: "Format non accepté : PDF, PNG, JPEG ou WEBP uniquement." };

  if (format === "application/pdf") {
    try {
      const pdf = await PDFDocument.load(contenu, { updateMetadata: false });
      if (pdf.isEncrypted) return { erreur: "PDF protégé par un mot de passe : exportez-le sans protection." };
      const pages = pdf.getPageCount();
      if (pages < 1) return { erreur: "Le PDF ne contient aucune page." };
      if (pages > MAX_PAGES_PDF) return { erreur: `PDF trop long (${pages} pages, ${MAX_PAGES_PDF} au maximum). Exportez seulement les pages utiles.` };
      return { type: format, pages };
    } catch (e) {
      const message = e instanceof Error ? e.message : "";
      return { erreur: /encrypt/i.test(message) ? "PDF protégé par un mot de passe : exportez-le sans protection." : "PDF illisible ou endommagé." };
    }
  }

  try {
    const m = await sharp(contenu, { limitInputPixels: 80_000_000 }).metadata();
    const type = m.format ? FORMATS_SHARP[m.format] : undefined;
    if (!type || type !== format) return { erreur: "Image non reconnue : PDF, PNG, JPEG ou WEBP uniquement." };
    if ((m.pages ?? 1) > 1) return { erreur: "Les images animées ne sont pas acceptées." };
    if (!m.width || !m.height) return { erreur: "Image illisible." };
    return { type, pages: 1 };
  } catch {
    return { erreur: "Image illisible ou corrompue." };
  }
}

/** Version envoyée au service d'IA : PDF tel quel ; image redimensionnée si besoin, métadonnées retirées. */
export async function preparerPourIA(contenu: Buffer, type: TypeSource): Promise<{ type: TypeSource; donnees: Buffer }> {
  if (type === "application/pdf") return { type, donnees: contenu };
  const base = sharp(contenu, { limitInputPixels: 80_000_000 }).rotate().resize({ width: COTE_MAX, height: COTE_MAX, fit: "inside", withoutEnlargement: true });
  const png = await base.clone().png({ compressionLevel: 9 }).toBuffer();
  if (png.length <= POIDS_MAX_IMAGE_IA) return { type: "image/png", donnees: png };
  return { type: "image/jpeg", donnees: await base.clone().jpeg({ quality: 90 }).toBuffer() };
}
