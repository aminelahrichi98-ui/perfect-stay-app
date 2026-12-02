import "server-only";
import { fournisseurClaude } from "./claude";
import { diagnostiquer, fournisseurChoisi, nettoyerCle, raisonIndisponible, type DiagnosticIA } from "./diagnostic";
import type { FournisseurExtraction } from "./fournisseur";

export type EtatIA = { disponible: boolean; nom: string; modele: string; raison: string };

const MODELE_PAR_DEFAUT = "claude-opus-5-5";
const MODELE_VALIDE = /^[a-z0-9][a-z0-9.-]{2,60}$/;

/**
 * Fournisseur d'extraction configuré sur le serveur, ou null.
 * ESTIMATEUR_IA_FOURNISSEUR choisit l'adaptateur (« claude » par défaut, y compris si la variable est vide) ;
 * le modèle vient des paramètres de l'estimateur.
 */
export function fournisseurExtraction(modeleParametre?: string | null): FournisseurExtraction | null {
  const choix = fournisseurChoisi(process.env).valeur;
  const modele = modeleParametre && MODELE_VALIDE.test(modeleParametre) ? modeleParametre : MODELE_PAR_DEFAUT;
  if (choix === "claude") {
    const cle = nettoyerCle(process.env.ANTHROPIC_API_KEY);
    return cle ? fournisseurClaude(cle, modele) : null;
  }
  return null;
}

/** Ce que ce serveur voit de la configuration (sans jamais exposer la clé) : pour la page Paramètres des administrateurs. */
export function diagnosticIA(): DiagnosticIA {
  return diagnostiquer(process.env);
}

export function etatIA(iaActive: boolean, modeleParametre?: string | null): EtatIA {
  const f = fournisseurExtraction(modeleParametre);
  if (!iaActive) return { disponible: false, nom: f?.nom ?? "", modele: f?.modele ?? "", raison: raisonIndisponible(diagnosticIA(), false) };
  if (!f) return { disponible: false, nom: "", modele: "", raison: raisonIndisponible(diagnosticIA(), true) };
  return { disponible: true, nom: f.nom, modele: f.modele, raison: "" };
}
