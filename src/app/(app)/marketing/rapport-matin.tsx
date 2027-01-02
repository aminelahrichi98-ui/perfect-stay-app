import { PlugZap } from "lucide-react";
import Link from "next/link";
import { Badge, buttonClass, Card, Notice } from "@/components/ui";
import { formatDevise, formatEntier } from "@/lib/creative";
import { formatJour } from "@/lib/dates";
import { ilYa } from "@/lib/meta-ads";
import { configMetaDepuisEnv } from "@/lib/meta-ads-serveur";
import { Alertes, CarteAnnonce, CommentaireClaude, Kpi, LienMeta, Variation } from "./meta/elements";
import { chargerRapport, derniereSynchroReussie, type EtatRapport } from "./meta/donnees";

/** « Rapport du matin » en haut de la page Marketing : leads, CPL, meilleures créatives, alertes et commentaire de Claude. */
export async function RapportMatin({ modifiable }: { modifiable: boolean }) {
  try {
    return await rapport(modifiable);
  } catch {
    // Un souci de lecture du rapport ne doit jamais empêcher d'afficher le reste de la page Marketing.
    return (
      <Card className="p-4 text-sm text-ink-2">
        Le rapport du matin n&apos;a pas pu être lu pour l&apos;instant. Les dépenses ci-dessous ne sont pas concernées ; réessayez dans un instant ou ouvrez l&apos;onglet <LienMeta>Meta Ads</LienMeta>.
      </Card>
    );
  }
}

async function rapport(modifiable: boolean) {
  const [etat, derniere] = await Promise.all([chargerRapport(), derniereSynchroReussie()]);
  return <VueRapport etat={etat} derniere={derniere} configure={configMetaDepuisEnv().ok} modifiable={modifiable} maintenant={new Date()} />;
}

/** Affichage du rapport (séparé du chargement des données pour pouvoir le vérifier avec des données d'exemple). */
export function VueRapport({ etat, derniere, configure, modifiable, maintenant }: { etat: EtatRapport; derniere: string | null; configure: boolean; modifiable: boolean; maintenant: Date }) {
  if (etat.etat !== "ok") {
    return (
      <section aria-labelledby="titre-rapport" className="space-y-3">
        <h2 id="titre-rapport" className="font-display text-xl font-semibold tracking-tight">
          Rapport du matin
        </h2>
        <Card className="flex flex-col items-start gap-3 p-5 sm:flex-row sm:items-center">
          <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-wine-50 text-wine-600">
            <PlugZap className="h-6 w-6" aria-hidden="true" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="font-medium">
              {etat.etat === "script" ? "Une dernière étape technique est nécessaire." : configure ? "Aucun rapport pour l'instant." : "Connectez Meta Ads pour recevoir ce rapport chaque matin."}
            </p>
            <p className="mt-0.5 text-sm text-ink-2 text-pretty">
              {etat.etat === "script"
                ? "Le script 0020_meta_ads.sql doit être exécuté une fois dans Supabase (SQL Editor)."
                : configure
                  ? "Le premier rapport est préparé demain matin, ou tout de suite avec « Actualiser » dans l'onglet Meta Ads."
                  : "Leads de la veille, coût par lead, créatives qui convertissent le mieux, alertes et commentaire de Claude, lus automatiquement dans votre compte publicitaire (lecture seule)."}
            </p>
          </div>
          {modifiable ? (
            <Link href="/marketing/meta" className={buttonClass(configure ? "secondary" : "primary", "md")}>
              {configure ? "Ouvrir Meta Ads" : "Connecter Meta Ads"}
            </Link>
          ) : null}
        </Card>
      </section>
    );
  }

  const { rapport: r, analyse } = etat;
  const d = r.devise;
  const ancien = derniere ? maintenant.getTime() - new Date(derniere).getTime() > 36 * 3_600_000 : true;
  const cibleTexte = !r.comparable ? "cible non comparable" : r.hier.cpl === null ? `cible ${formatDevise(r.cpl.cible, d)}` : r.hier.cpl <= r.cpl.cible ? `dans la cible de ${formatDevise(r.cpl.cible, d)}` : r.hier.cpl <= r.cpl.cible * r.cpl.tolerance ? `un peu au-dessus de la cible de ${formatDevise(r.cpl.cible, d)}` : `au-dessus de la cible de ${formatDevise(r.cpl.cible, d)}`;
  const partBudget = r.mois.partBudget;

  return (
    <section aria-labelledby="titre-rapport" className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-1">
        <div>
          <h2 id="titre-rapport" className="font-display text-xl font-semibold tracking-tight">
            Rapport du matin
          </h2>
          <p className="text-sm text-ink-2">
            Journée du {formatJour(etat.jour)} · Meta Ads, lecture seule
          </p>
        </div>
        <p className="text-sm text-ink-3">
          Mis à jour {ilYa(new Date(etat.majLe), maintenant)} · <LienMeta>détail et connexion</LienMeta>
        </p>
      </div>

      {ancien ? <Notice ton="danger">La dernière mise à jour réussie de Meta date de plus de 36 heures{derniere ? ` (${ilYa(new Date(derniere), maintenant)})` : ""} : ces chiffres peuvent être dépassés. Ouvrez l&apos;onglet Meta Ads pour voir la cause.</Notice> : null}

      <ul className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <li>
          <Kpi
            titre="Leads hier"
            valeur={formatEntier(r.hier.leads)}
            note={
              <>
                veille : {formatEntier(r.veille.leads)} <Variation courant={r.hier.leads} avant={r.veille.leads} />
              </>
            }
          />
        </li>
        <li>
          <Kpi titre="Dépenses hier" valeur={formatDevise(r.hier.depenses, d)} note={`veille : ${formatDevise(r.veille.depenses, d)}`} />
        </li>
        <li>
          <Kpi titre="Coût par lead hier" valeur={r.hier.cpl === null ? "—" : formatDevise(r.hier.cpl, d)} note={r.hier.cpl === null ? "aucun lead hier" : `${cibleTexte}${r.comparable && !r.cpl.confirme ? " (à confirmer)" : ""}`} />
        </li>
        <li>
          <Kpi
            titre="7 derniers jours"
            valeur={`${formatEntier(r.sept.leads)} lead${r.sept.leads > 1 ? "s" : ""}`}
            note={
              <>
                CPL {r.sept.cpl === null ? "—" : formatDevise(r.sept.cpl, d)} <Variation courant={r.sept.cpl} avant={r.septPrecedents.cpl} meilleurSiBaisse /> · dépensé {formatDevise(r.sept.depenses, d)}
              </>
            }
          />
        </li>
      </ul>

      {partBudget !== null ? (
        <Card className="p-4">
          <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 text-sm">
            <span className="font-medium">Budget du mois</span>
            <span className="num text-ink-2">
              {formatDevise(r.mois.depenses, d)} sur {formatDevise(r.mois.budget, d)} ({Math.round(partBudget * 100)} %) · {Math.round(r.mois.partMois * 100)} % du mois écoulé
            </span>
          </div>
          <div className="mt-2 h-2 overflow-hidden rounded-full bg-sunken" role="progressbar" aria-label="Budget du mois dépensé" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.min(100, Math.round(partBudget * 100))}>
            <div className={partBudget > 1 ? "h-full bg-danger" : partBudget > r.mois.partMois + 0.15 ? "h-full bg-warn" : "h-full bg-wine-600"} style={{ width: `${Math.min(100, partBudget * 100)}%` }} />
          </div>
        </Card>
      ) : null}

      <Alertes alertes={r.alertes} />

      <CommentaireClaude analyse={analyse} modele={etat.modele} erreur={etat.erreurAnalyse} voirErreur={modifiable} />

      <div>
        <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="font-display text-lg font-semibold tracking-tight">Créatives qui convertissent le mieux</h3>
          <span className="text-sm text-ink-3">sur 7 jours, au coût par lead le plus bas</span>
        </div>
        {r.meilleures.length ? (
          <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {r.meilleures.slice(0, 3).map((a) => (
              <li key={a.adId}>
                <CarteAnnonce a={a} devise={d} />
              </li>
            ))}
          </ul>
        ) : (
          <Card className="p-4 text-sm text-ink-2">Aucune publicité n&apos;a encore généré de lead sur les 7 derniers jours.</Card>
        )}
        <p className="mt-2 text-sm text-ink-3">
          <LienMeta>Voir toutes les publicités, les campagnes et le jour par jour</LienMeta> {r.meilleures.some((a) => a.provisoire) ? <Badge className="ml-1">classement indicatif tant qu&apos;il y a peu de leads</Badge> : null}
        </p>
      </div>
    </section>
  );
}
