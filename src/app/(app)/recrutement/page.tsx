import { Notice, PageHeader } from "@/components/ui";
import { exigerAcces, peutModifier } from "@/lib/auth";
import { lireCandidat } from "@/lib/recrutement";
import { createClient } from "@/lib/supabase/server";
import { Candidats } from "./candidats";

export const metadata = { title: "Recrutement" };

export default async function PageRecrutement() {
  const u = await exigerAcces("recrutement");
  const supabase = await createClient();
  const { data, error } = await supabase.from("candidats").select("id, nom, telephone, poste, note_vocale, experience, statut, notes, onboarding, date_ajout");

  if (error) {
    return (
      <>
        <PageHeader titre="Recrutement" description="Les candidats, leurs notes vocales et l'onboarding des recrutés." />
        <Notice ton="danger">
          La liste des candidats n&apos;a pas pu être chargée. Si vous venez d&apos;installer ce module, la table n&apos;existe peut-être pas encore : exécutez une fois le fichier supabase/migrations/0017_recrutement.sql dans le SQL Editor de Supabase, puis rechargez la page.
        </Notice>
      </>
    );
  }

  return <Candidats candidats={(data ?? []).map(lireCandidat)} modifiable={peutModifier(u, "recrutement")} />;
}
