"use server";

import { revalidatePath } from "next/cache";
import { POLES } from "@/lib/modules";
import { basculerEtape, codePourPoste, lireCandidat, lirePoste, nomDejaPris, statutValide, validerPoste, validerSaisie, type Saisie } from "@/lib/recrutement";
import { createClient } from "@/lib/supabase/server";
import { gestionnaire, UUID, type Etat } from "../operations/droits";

// « layout » : rafraîchit aussi les pages de chaque poste (/recrutement/<poste>)
const rafraichir = () => revalidatePath("/recrutement", "layout");
const NON_AUTORISE = "Vous n'avez pas le droit de modifier les candidats.";

export type CandidatSaisi = Saisie & { id?: string };

/** Ajout rapide ou modification d'un candidat. Le statut n'est jamais touché ici (« Nouveau » à la création). */
export async function enregistrerCandidat(c: CandidatSaisi): Promise<Etat> {
  if (!(await gestionnaire("recrutement"))) return { erreur: NON_AUTORISE };
  if (c.id !== undefined && !UUID.test(c.id)) return { erreur: "Candidat invalide." };
  const v = validerSaisie({ nom: c.nom, telephone: c.telephone, poste: c.poste, note_vocale: c.note_vocale, experience: c.experience, poste_actuel: c.poste_actuel, experience_poste: c.experience_poste, notes: c.notes });
  if (!v.ok) return { erreur: v.erreur };
  const supabase = await createClient();
  const { data: poste } = await supabase.from("recrutement_postes").select("code").eq("code", v.valeur.poste).maybeSingle();
  if (!poste) return { erreur: "Choisissez le poste." };
  if (c.id) {
    const { error } = await supabase.from("candidats").update(v.valeur).eq("id", c.id);
    if (error) return { erreur: "Le candidat n'a pas pu être enregistré." };
  } else {
    const { error } = await supabase.from("candidats").insert(v.valeur);
    if (error) return { erreur: "Le candidat n'a pas pu être ajouté." };
  }
  rafraichir();
  return { succes: "ok" };
}

/** Changement de statut en un clic depuis la ligne. */
export async function changerStatut(id: string, statut: string): Promise<Etat> {
  if (!(await gestionnaire("recrutement"))) return { erreur: NON_AUTORISE };
  if (!UUID.test(id) || !statutValide(statut)) return { erreur: "Statut invalide." };
  const supabase = await createClient();
  const { error } = await supabase.from("candidats").update({ statut }).eq("id", id);
  if (error) return { erreur: "Le statut n'a pas pu être changé." };
  rafraichir();
  return { succes: "ok" };
}

/** Coche ou décoche une étape d'onboarding ; la progression est enregistrée dans la fiche du candidat. */
export async function cocherEtape(id: string, etapeId: string, coche: boolean): Promise<Etat> {
  if (!(await gestionnaire("recrutement"))) return { erreur: NON_AUTORISE };
  if (!UUID.test(id) || typeof etapeId !== "string") return { erreur: "Étape invalide." };
  const supabase = await createClient();
  const { data, error: lecture } = await supabase.from("candidats").select("id, nom, telephone, poste, note_vocale, experience, statut, notes, onboarding, date_ajout").eq("id", id).maybeSingle();
  if (lecture || !data) return { erreur: "Candidat introuvable." };
  const c = lireCandidat(data);
  const suite = basculerEtape(c.onboarding, c.poste, etapeId, coche);
  if (!suite) return { erreur: "Cette étape n'existe pas pour ce poste." };
  const { error } = await supabase.from("candidats").update({ onboarding: suite }).eq("id", id);
  if (error) return { erreur: "L'étape n'a pas pu être enregistrée." };
  rafraichir();
  return { succes: "ok" };
}

export async function supprimerCandidat(id: string): Promise<Etat> {
  if (!(await gestionnaire("recrutement")) || !UUID.test(id)) return { erreur: NON_AUTORISE };
  const supabase = await createClient();
  const { error } = await supabase.from("candidats").delete().eq("id", id);
  if (error) return { erreur: "Le candidat n'a pas pu être supprimé." };
  rafraichir();
  return { succes: "ok" };
}

const CODE_POSTE = /^[a-z0-9_]{1,60}$/;
const NON_AUTORISE_POSTE = "Vous n'avez pas le droit de modifier les postes.";

export type PosteSaisi = { code?: string; nom: string; pole: string };

/** Création (sans code) ou modification (nom, équipe / pôle) d'un poste. L'identifiant d'un poste ne change jamais. */
export async function enregistrerPoste(p: PosteSaisi): Promise<Etat> {
  if (!(await gestionnaire("recrutement"))) return { erreur: NON_AUTORISE_POSTE };
  if (p.code !== undefined && !CODE_POSTE.test(p.code)) return { erreur: "Poste invalide." };
  const v = validerPoste(p, POLES);
  if (!v.ok) return { erreur: v.erreur };
  const supabase = await createClient();
  const { data, error: lecture } = await supabase.from("recrutement_postes").select("code, nom, pole");
  if (lecture) return { erreur: "Les postes n'ont pas pu être lus." };
  const postes = (data ?? []).map(lirePoste);
  if (nomDejaPris(v.valeur.nom, postes, p.code)) return { erreur: "Un poste porte déjà ce nom." };
  if (p.code) {
    if (!postes.some((x) => x.code === p.code)) return { erreur: "Ce poste n'existe plus." };
    const { error } = await supabase.from("recrutement_postes").update(v.valeur).eq("code", p.code);
    if (error) return { erreur: "Le poste n'a pas pu être enregistré." };
  } else {
    const { error } = await supabase.from("recrutement_postes").insert({ code: codePourPoste(v.valeur.nom, postes.map((x) => x.code)), ...v.valeur });
    if (error) return { erreur: "Le poste n'a pas pu être créé." };
  }
  rafraichir();
  return { succes: "ok" };
}

/** Suppression d'un poste : refusée tant qu'il a des candidats (la base le garantit aussi). */
export async function supprimerPoste(code: string): Promise<Etat> {
  if (!(await gestionnaire("recrutement"))) return { erreur: NON_AUTORISE_POSTE };
  if (!CODE_POSTE.test(code)) return { erreur: "Poste invalide." };
  const supabase = await createClient();
  const { count } = await supabase.from("candidats").select("id", { count: "exact", head: true }).eq("poste", code);
  if (count) return { erreur: `Ce poste a encore ${count} candidat${count > 1 ? "s" : ""} : supprimez-les ou changez leur poste avant de le supprimer.` };
  const { error } = await supabase.from("recrutement_postes").delete().eq("code", code);
  if (error) return { erreur: "Le poste n'a pas pu être supprimé." };
  rafraichir();
  return { succes: "ok" };
}
