"use server";

import { revalidatePath } from "next/cache";
import { diagnostiquer, synchroniser, type EtapeDiagnostic } from "@/lib/meta-ads-serveur";
import { createAdminClient } from "@/lib/supabase/admin";
import { gestionnaire } from "../../operations/droits";

const NON_AUTORISE = "Vous n'avez pas le droit de modifier le Marketing.";

/** Relit Meta tout de suite (en plus de la mise à jour automatique du matin). Au plus une fois toutes les 2 minutes. */
export async function actualiserMeta(): Promise<{ erreur?: string; succes?: string; avertissements?: string[] }> {
  const u = await gestionnaire("marketing");
  if (!u) return { erreur: NON_AUTORISE };
  try {
    const { data } = await createAdminClient().from("meta_synchros").select("debut").in("statut", ["ok", "partiel"]).order("debut", { ascending: false }).limit(1).maybeSingle();
    if (data && Date.now() - new Date(data.debut).getTime() < 120_000) return { erreur: "Les chiffres viennent d'être mis à jour (moins de 2 minutes) : patientez un instant." };
  } catch {
    // table absente : synchroniser() l'expliquera
  }
  const r = await synchroniser({ declencheur: "manuel", utilisateurId: u.id });
  revalidatePath("/marketing", "layout");
  if (!r.ok) return { erreur: r.erreur };
  return { succes: `Mise à jour terminée : ${r.lignes} ligne${r.lignes > 1 ? "s" : ""} de chiffres, ${r.annonces} publicité${r.annonces > 1 ? "s" : ""}.${r.commentaire === "erreur" ? ` Commentaire de Claude indisponible : ${r.erreurCommentaire}` : ""}`, avertissements: r.avertissements };
}

/** Test de connexion : montre exactement ce que répond Meta, sans rien modifier. */
export async function testerMeta(): Promise<{ erreur?: string; etapes?: EtapeDiagnostic[] }> {
  if (!(await gestionnaire("marketing"))) return { erreur: NON_AUTORISE };
  try {
    return { etapes: await diagnostiquer() };
  } catch {
    return { erreur: "Le test n'a pas pu aller au bout. Réessayez dans un instant." };
  }
}
