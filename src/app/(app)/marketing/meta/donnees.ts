import "server-only";
import { type AnalyseClaude, type AnnonceInfo, type LigneJour, type RapportMatin } from "@/lib/meta-ads";
import { lireInfosAnnonces, lireLignesJournalieres } from "@/lib/meta-ads-serveur";
import { createAdminClient } from "@/lib/supabase/admin";

/*
  Lecture des données de Meta Ads pour les écrans. L'accès est déjà vérifié par la page (droit Marketing) ;
  la lecture se fait côté serveur avec le client « service », comme pour les autres totaux de la page Marketing.
*/

const tableAbsente = (e: { code?: string; message?: string } | null) => Boolean(e && (e.code === "42P01" || e.code === "PGRST205" || (/meta_(rapports|synchros|annonces)/.test(e.message ?? "") && /not find|does not exist/i.test(e.message ?? ""))));

export type EtatRapport =
  | { etat: "script" }
  | { etat: "vide" }
  | { etat: "ok"; jour: string; rapport: RapportMatin; analyse: AnalyseClaude | null; modele: string; erreurAnalyse: string; majLe: string };

export async function chargerRapport(): Promise<EtatRapport> {
  const { data, error } = await createAdminClient().from("meta_rapports").select("jour, contenu, commentaire, modele, commentaire_erreur, maj_le").order("jour", { ascending: false }).limit(1).maybeSingle();
  if (error) {
    if (tableAbsente(error)) return { etat: "script" };
    throw new Error("Le rapport du matin n'a pas pu être lu.");
  }
  if (!data) return { etat: "vide" };
  return { etat: "ok", jour: data.jour, rapport: data.contenu as RapportMatin, analyse: (data.commentaire as AnalyseClaude | null) ?? null, modele: data.modele, erreurAnalyse: data.commentaire_erreur, majLe: data.maj_le };
}

export type Synchro = { id: string; debut: string; fin: string | null; statut: string; declencheur: string; lignes: number; annonces: number; ignorees: number; avertissements: string[]; erreur: string };

/** Les dernières mises à jour (null si le script 0020 n'a pas encore été exécuté). */
export async function chargerSynchros(n = 8): Promise<Synchro[] | null> {
  const { data, error } = await createAdminClient().from("meta_synchros").select("id, debut, fin, statut, declencheur, lignes, annonces, ignorees, avertissements, erreur").order("debut", { ascending: false }).limit(n);
  if (error) {
    if (tableAbsente(error)) return null;
    throw new Error("Le journal des mises à jour n'a pas pu être lu.");
  }
  return (data ?? []).map((s) => ({ ...s, avertissements: Array.isArray(s.avertissements) ? s.avertissements.filter((x: unknown): x is string => typeof x === "string") : [] }));
}

/** Dernière mise à jour réussie (le plus récent « ok » ou « partiel »), pour signaler des chiffres anciens. */
export async function derniereSynchroReussie(): Promise<string | null> {
  const { data } = await createAdminClient().from("meta_synchros").select("debut").in("statut", ["ok", "partiel"]).order("debut", { ascending: false }).limit(1).maybeSingle();
  return data?.debut ?? null;
}

/** Lignes journalières des 30 derniers jours et informations des publicités, pour l'onglet Meta Ads. */
export async function chargerDetail(jourRef: string, du: string): Promise<{ lignes: LigneJour[]; annonces: Record<string, AnnonceInfo> }> {
  const admin = createAdminClient();
  const [lignes, annonces] = await Promise.all([lireLignesJournalieres(admin, du, jourRef), lireInfosAnnonces(admin)]);
  return { lignes, annonces };
}
