import Link from "next/link";
import { notFound } from "next/navigation";
import { Notice, PageHeader } from "@/components/ui";
import { exigerAcces, peutModifier } from "@/lib/auth";
import { lireCandidat, lirePoste } from "@/lib/recrutement";
import { createClient } from "@/lib/supabase/server";
import { Candidats } from "../candidats";

export const metadata = { title: "Recrutement" };

const COLONNES = "id, nom, telephone, poste, note_vocale, experience, poste_actuel, experience_poste, statut, notes, onboarding, date_ajout";

/** /recrutement/<poste> : les candidats d'un poste. /recrutement/tous : les candidats de tous les postes. */
export default async function PageCandidatsDuPoste({ params }: { params: Promise<{ poste: string }> }) {
  const { poste } = await params;
  const u = await exigerAcces("recrutement");
  const supabase = await createClient();
  const tous = poste === "tous";
  const requete = supabase.from("candidats").select(COLONNES);
  const [postes, candidats] = await Promise.all([supabase.from("recrutement_postes").select("code, nom, pole"), tous ? requete : requete.eq("poste", poste)]);

  if (postes.error || candidats.error) {
    return (
      <>
        <PageHeader titre="Recrutement" description="Les candidats d'un poste." />
        <Notice ton="danger">
          Les candidats n&apos;ont pas pu être chargés. Si vous venez de mettre à jour ce module, la base n&apos;est peut-être pas à jour : exécutez une fois, dans l&apos;ordre, les fichiers supabase/migrations/0017_recrutement.sql, 0018_recrutement_poste_actuel.sql puis 0019_recrutement_postes.sql dans le SQL Editor de Supabase, puis rechargez la page.{" "}
          <Link href="/recrutement" className="font-medium underline">
            Retour aux postes
          </Link>
        </Notice>
      </>
    );
  }

  const liste = (postes.data ?? []).map(lirePoste);
  const courant = tous ? undefined : liste.find((p) => p.code === poste);
  if (!tous && !courant) notFound();

  return <Candidats candidats={(candidats.data ?? []).map(lireCandidat)} postes={liste} courant={courant} modifiable={peutModifier(u, "recrutement")} />;
}
