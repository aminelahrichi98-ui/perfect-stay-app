/*
  Contrat d'un fournisseur d'extraction (Claude aujourd'hui, un autre demain) : le reste de l'application
  ne dépend que de ce type, jamais d'un SDK particulier.
*/
import type { ExtractionIA } from "../extraction.ts";
import type { TypeSource } from "../fichiers.ts";

/** Une source à lire : capture d'écran (image) ou rapport PDF, numérotée dans l'ordre de l'import. */
export type CaptureIA = { numero: number; type: TypeSource; donnees: Buffer; pages: number };

export type CodeErreurIA = "non_configure" | "cle_invalide" | "credit" | "refus" | "limite" | "surcharge" | "trop_long" | "format" | "reseau" | "delai" | "autre";
export type ResultatIA =
  // repli : le modèle principal a décliné et un autre a pris le relais ; repliIndisponible : le service a refusé l'option de repli, la lecture s'est faite sans
  | { ok: true; extraction: ExtractionIA; modele: string; repli: boolean; repliIndisponible?: boolean }
  // detail : message technique du service (sans secret), réservé au test d'administration
  | { ok: false; code: CodeErreurIA; erreur: string; detail?: string };

export interface FournisseurExtraction {
  readonly nom: string;
  readonly modele: string;
  extraire(captures: CaptureIA[], contexte?: { segmentAttendu?: string }): Promise<ResultatIA>;
}
