"use server";

import { revalidatePath } from "next/cache";
import { basculerEtape, lireCandidat, statutValide, validerSaisie, type Saisie } from "@/lib/recrutement";
import { createClient } from "@/lib/supabase/server";
import { gestionnaire, UUID, type Etat } from "../operations/droits";

const rafraichir = () => revalidatePath("/recrutement");
const NON_AUTORISE = "Vous n'avez pas le droit de modifier les candidats.";

export type CandidatSaisi = Saisie & { id?: string };

/** Ajout rapide ou modification d'un candidat. Le statut n'est jamais touché ici (« Nouveau » à la création). */
export async function enregistrerCandidat(c: CandidatSaisi): Promise<Etat> {
  if (!(await gestionnaire("recrutement"))) return { erreur: NON_AUTORISE };
  if (c.id !== undefined && !UUID.test(c.id)) return { erreur: "Candidat invalide." };
  const v = validerSaisie({ nom: c.nom, telephone: c.telephone, poste: c.poste, note_vocale: c.note_vocale, experience: c.experience, poste_actuel: c.poste_actuel, experience_poste: c.experience_poste, notes: c.notes });
  if (!v.ok) return { erreur: v.erreur };
  const supabase = await createClient();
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
