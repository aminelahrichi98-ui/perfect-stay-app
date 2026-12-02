/*
  Réponse de l'IA en JSON simple (sans « sortie structurée » imposée par le service, dont la limite de complexité
  est dépassée par ce formulaire) : on demande le JSON dans le texte, puis on l'extrait, on complète les champs
  oubliés et on le valide nous-mêmes avec le schéma. Fonctions pures, testées.
*/
import { z } from "zod";
import { extractionVide, SchemaExtractionIA, type ExtractionIA } from "../extraction.ts";

const estObjet = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** Premier objet JSON équilibré d'un texte : ignore les phrases autour et les blocs ```json. */
export function extraireJson(texte: string): unknown {
  const t = texte.replace(/```(?:json)?/gi, " ");
  const debut = t.indexOf("{");
  if (debut < 0) return undefined;
  let profondeur = 0;
  let dansChaine = false;
  let echappe = false;
  for (let i = debut; i < t.length; i++) {
    const c = t[i];
    if (dansChaine) {
      if (echappe) echappe = false;
      else if (c === "\\") echappe = true;
      else if (c === '"') dansChaine = false;
      continue;
    }
    if (c === '"') dansChaine = true;
    else if (c === "{") profondeur++;
    else if (c === "}" && --profondeur === 0) {
      try {
        return JSON.parse(t.slice(debut, i + 1));
      } catch {
        return undefined;
      }
    }
  }
  return undefined;
}

/**
 * Remplit le modèle avec ce que l'IA a répondu : clé oubliée ou valeur nulle = valeur vide du modèle ;
 * nombre à la place d'un texte (et inversement) converti ; valeur nue à la place d'une « valeur lue » prise comme texte lu.
 */
export function completer<T>(modele: T, valeur: unknown): T {
  if (estObjet(modele)) {
    if (!estObjet(valeur)) {
      if ("texte" in modele && (typeof valeur === "string" || typeof valeur === "number")) return { ...modele, texte: String(valeur), confiance: "moyenne" } as T;
      return modele;
    }
    return Object.fromEntries(Object.entries(modele).map(([k, m]) => [k, completer(m, valeur[k])])) as T;
  }
  if (Array.isArray(modele)) return (Array.isArray(valeur) ? valeur : modele) as T; // éléments validés ensuite par le schéma
  if (typeof modele === "string") return (typeof valeur === "string" ? valeur : typeof valeur === "number" ? String(valeur) : modele) as T;
  if (typeof modele === "number") {
    const n = typeof valeur === "string" && valeur.trim() !== "" ? Number(valeur) : valeur;
    return (typeof n === "number" && Number.isInteger(n) ? n : modele) as T;
  }
  if (typeof modele === "boolean") return (typeof valeur === "boolean" ? valeur : modele) as T;
  return modele;
}

export type LectureReponse = { ok: true; extraction: ExtractionIA } | { ok: false; erreurs: string };

/** Texte de réponse de l'IA → extraction validée, ou la liste des erreurs (pour une demande de correction). */
export function lireReponse(texte: string): LectureReponse {
  const brut = extraireJson(texte);
  if (brut === undefined) return { ok: false, erreurs: "Aucun objet JSON valide n'a été trouvé dans la réponse (JSON incomplet, mal formé ou absent)." };
  const r = SchemaExtractionIA.safeParse(completer(extractionVide(), brut));
  if (r.success) return { ok: true, extraction: r.data };
  return { ok: false, erreurs: r.error.issues.slice(0, 12).map((i) => `${i.path.join(".") || "(racine)"} : ${i.message}`).join(" ; ") };
}

/* ------------------------------ Guide du format donné à l'IA ------------------------------ */

type NoeudSchema = { description?: string; properties?: Record<string, NoeudSchema>; items?: NoeudSchema; $ref?: string; enum?: unknown[]; type?: string };

/** Valeur d'exemple d'un élément de liste : texte vide, 0, false, première valeur d'une énumération. */
function exemple(n: NoeudSchema, defs: Record<string, NoeudSchema>): unknown {
  const noeud = n.$ref ? (defs[n.$ref.replace("#/$defs/", "")] ?? n) : n;
  if (noeud.enum) return noeud.enum[0];
  if (noeud.properties) return Object.fromEntries(Object.entries(noeud.properties).map(([k, v]) => [k, exemple(v, defs)]));
  if (noeud.items) return [];
  if (noeud.type === "integer" || noeud.type === "number") return 0;
  if (noeud.type === "boolean") return false;
  return "";
}

/** Explications des champs, formes d'un élément de liste et valeurs permises, tirées du schéma lui-même. */
export function guideFormat(): { modele: string; elements: string; explications: string[]; valeurs: string[] } {
  const js = z.toJSONSchema(SchemaExtractionIA, { reused: "ref" }) as unknown as NoeudSchema & { $defs?: Record<string, NoeudSchema> };
  const defs = js.$defs ?? {};
  const explications: string[] = [];
  const valeurs: string[] = [];
  const marcher = (n: NoeudSchema, chemin: string) => {
    if (n.description && chemin) explications.push(`${chemin} : ${n.description}`);
    const cible = n.$ref ? defs[n.$ref.replace("#/$defs/", "")] : undefined;
    if (cible?.enum) valeurs.push(`${chemin} : ${cible.enum.map((v) => `« ${String(v)} »`).join(", ")}`);
    if (n.enum) valeurs.push(`${chemin} : ${n.enum.map((v) => `« ${String(v)} »`).join(", ")}`);
    for (const [k, v] of Object.entries(n.properties ?? {})) marcher(v, chemin ? `${chemin}.${k}` : k);
    if (n.items) marcher(n.items, `${chemin}[]`);
  };
  marcher(js, "");
  const listes = Object.entries(js.properties ?? {}).filter(([, v]) => v.items);
  const elements = Object.fromEntries(listes.map(([k, v]) => [k, v.items ? exemple(v.items, defs) : null]).filter(([, v]) => v !== null && typeof v === "object"));
  return { modele: JSON.stringify(extractionVide(), null, 1), elements: JSON.stringify(elements, null, 1), explications, valeurs: [...new Set(valeurs)] };
}
