import { Notice, PageHeader } from "@/components/ui";
import { exigerAcces, peutModifier } from "@/lib/auth";
import { compterParPoste, lirePoste } from "@/lib/recrutement";
import { createClient } from "@/lib/supabase/server";
import { Postes } from "./postes";

export const metadata = { title: "Recrutement" };

export default async function PageRecrutement() {
  const u = await exigerAcces("recrutement");
  const supabase = await createClient();
  const [postes, candidats] = await Promise.all([
    supabase.from("recrutement_postes").select("code, nom, pole"),
    supabase.from("candidats").select("poste, statut"),
  ]);

  if (postes.error || candidats.error) {
    return (
      <>
        <PageHeader titre="Recrutement" description="Les postes à pourvoir, par équipe ou pôle." />
        <Notice ton="danger">
          La liste des postes n&apos;a pas pu être chargée. Si vous venez d&apos;installer ou de mettre à jour ce module, la base n&apos;est peut-être pas à jour : exécutez une fois, dans l&apos;ordre, les fichiers supabase/migrations/0017_recrutement.sql, 0018_recrutement_poste_actuel.sql puis 0019_recrutement_postes.sql dans le SQL Editor de Supabase, puis rechargez la page.
        </Notice>
      </>
    );
  }

  return <Postes postes={(postes.data ?? []).map(lirePoste)} compteurs={compterParPoste(candidats.data ?? [])} modifiable={peutModifier(u, "recrutement")} />;
}
