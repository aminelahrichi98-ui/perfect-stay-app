import { Card, Notice } from "@/components/ui";
import { exigerAcces } from "@/lib/auth";
import { jour } from "@/lib/estimation/format";
import { diagnosticIA, etatIA } from "@/lib/marche/ia";
import { chargerParametres } from "@/lib/marche/serveur";
import { createClient } from "@/lib/supabase/server";
import { FormulaireParametresEstimateur, ListeOffres, ListeTemoignages } from "./formulaires";
import { TestIA } from "./test-ia";

export const metadata = { title: "Paramètres de l'estimateur" };
// Le test de lecture automatique (action serveur de cette page) appelle le service d'IA : jusqu'à 2 minutes
export const maxDuration = 120;

export default async function PageParametres() {
  const u = await exigerAcces("estimateur");
  const supabase = await createClient();
  const [p, { data: ligne }, { data: offres }, { data: temoignages }] = await Promise.all([
    chargerParametres(supabase),
    supabase.from("estimateur_parametres").select("*").maybeSingle(),
    supabase.from("estimateur_offres").select("id, titre, description, duree_mois, conditions, debut, fin, actif").order("created_at"),
    supabase.from("estimateur_temoignages").select("id, auteur, contexte, texte, verifie, actif").order("created_at"),
  ]);
  const ia = etatIA(p.donnees.iaActive, p.donnees.iaModele);
  const diag = u.admin ? diagnosticIA() : null;

  return (
    <div className="max-w-4xl space-y-5">
      {!u.admin ? <Notice ton="info">Consultation seule : seul un administrateur peut modifier ces paramètres.</Notice> : null}
      {!ligne ? <Notice ton="danger">Paramètres introuvables : la migration 0015 n&apos;a pas encore été appliquée dans Supabase.</Notice> : null}
      <Card className="space-y-2 p-4 text-sm">
        <p className="font-medium">Lecture automatique des rapports PriceLabs (PDF et captures)</p>
        <p className={ia.disponible ? "text-ok" : "text-warn"}>
          {ia.disponible
            ? `Activée : ${ia.nom}, modèle ${ia.modele}. Chaque fichier envoyé dans « Base marché » est lu automatiquement ; vous vérifiez ensuite les chiffres avant de valider. La clé reste sur le serveur.`
            : ia.raison}
        </p>
        {!ia.disponible && p.donnees.iaActive ? (
          <p className="text-xs text-ink-3">
            Pour l&apos;activer : créez une clé sur console.anthropic.com (API Keys), ajoutez-la dans Vercel (Settings → Environment Variables, nom <strong>ANTHROPIC_API_KEY</strong>, environnement Production), puis relancez un déploiement (Deployments → Redeploy).
          </p>
        ) : null}
        <TestIA disponible={ia.disponible} admin={u.admin} />
        {diag ? (
          <details className="rounded-lg bg-sunken/60 px-3 py-2 text-xs text-ink-2" open={!ia.disponible}>
            <summary className="cursor-pointer font-medium">Ce que le serveur voit (administrateur)</summary>
            <ul className="mt-2 list-disc space-y-1 pl-5">
              <li>
                Version du site : <strong>{diag.hebergement.environnement}</strong>
                {diag.hebergement.projetUrl ? ` · projet ${diag.hebergement.projetUrl}` : ""}
                {diag.hebergement.commit ? ` · version ${diag.hebergement.commit}` : ""}
              </li>
              <li>
                Clé ANTHROPIC_API_KEY :{" "}
                <strong>{diag.cle.etat === "absente" ? "introuvable sur ce serveur" : diag.cle.etat === "vide" ? "présente mais vide" : `présente (${diag.cle.longueur} caractères${diag.cle.formatReconnu ? ", format sk-ant- reconnu" : ", ne commence pas par sk-ant-"}${diag.cle.guillemets ? ", guillemets retirés" : ""})`}</strong>
              </li>
              <li>
                Fournisseur : {diag.fournisseur.valeur}
                {diag.fournisseur.defaut ? " (par défaut)" : ""}
                {diag.fournisseur.reconnu ? "" : " : inconnu"}
              </li>
              {diag.variablesProches.length ? <li className="text-warn">Variables au nom proche vues par le serveur : {diag.variablesProches.join(", ")}</li> : null}
            </ul>
            <p className="mt-2 text-ink-3">La valeur de la clé n&apos;est jamais affichée. Si vous venez d&apos;ajouter ou de modifier une variable dans Vercel, elle ne sera visible qu&apos;après un nouveau déploiement.</p>
          </details>
        ) : null}
        {p.majLe ? <p className="text-xs text-ink-3">Paramètres modifiés le {jour(p.majLe)}.</p> : null}
      </Card>
      {ligne ? <FormulaireParametresEstimateur initial={ligne} modifiable={u.admin} /> : null}
      <ListeOffres offres={offres ?? []} modifiable={u.admin} />
      <ListeTemoignages temoignages={temoignages ?? []} modifiable={u.admin} />
    </div>
  );
}
