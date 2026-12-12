import Link from "next/link";
import { Badge, Card, Notice } from "@/components/ui";
import { cn } from "@/lib/cn";
import { formatDevise, formatEntier, formatPourcent, type Indicateurs } from "@/lib/creative";
import { formatJour } from "@/lib/dates";
import { formatDateHeure } from "@/lib/format";
import { ilYa, type TopAnnonce } from "@/lib/meta-ads";
import { BoutonsMeta } from "./boutons";
import type { Synchro } from "./donnees";
import { BadgeAvis, Vignette } from "./elements";

const STATUTS_SYNCHRO: Record<string, { label: string; ton: "ok" | "attention" | "danger" | "neutre" }> = {
  ok: { label: "Réussie", ton: "ok" },
  partiel: { label: "Avec avertissements", ton: "attention" },
  erreur: { label: "Échec", ton: "danger" },
  en_cours: { label: "En cours", ton: "neutre" },
};

const STATUTS_DIFFUSION: Record<string, string> = { ACTIVE: "En diffusion", PAUSED: "En pause", CAMPAIGN_PAUSED: "Campagne en pause", ADSET_PAUSED: "Ensemble en pause", ARCHIVED: "Archivée", DELETED: "Supprimée", WITH_ISSUES: "Problème", DISAPPROVED: "Refusée", PENDING_REVIEW: "En vérification", IN_PROCESS: "En cours de traitement" };

const GUIDE = [
  "Ouvrez business.facebook.com, puis « Paramètres de l'entreprise » (roue dentée).",
  "Utilisateurs > Utilisateurs système > « Ajouter » : nom « Perfect Stay lecture », rôle « Employé ».",
  "Sélectionnez cet utilisateur > « Ajouter des actifs » > Comptes publicitaires > votre compte > activez uniquement « Afficher les performances » (lecture seule) > Enregistrer.",
  "Cliquez « Générer un jeton » > choisissez l'application Meta déjà utilisée pour vos leads (si elle n'apparaît pas : Comptes > Applications > Ajouter) > expiration « Jamais » > cochez uniquement « ads_read » > Générer. Copiez le jeton : Meta ne le montre qu'une fois.",
  "Dans Vercel > Settings > Environment Variables (environnement Production) : ajoutez META_ADS_ACCESS_TOKEN (le jeton) et META_AD_ACCOUNT_ID (le numéro de votre compte publicitaire, visible dans le gestionnaire de publicités). Ne les envoyez jamais dans un message et ne les écrivez jamais dans le code.",
  "Vercel > Deployments > « Redeploy » : une variable n'est lue que par les déploiements créés après son ajout.",
  "Si ce n'est pas déjà fait, exécutez une fois le script 0020_meta_ads.sql dans Supabase (SQL Editor).",
  "Revenez ici : « Tester la connexion », puis « Actualiser maintenant ». Ensuite, la mise à jour se fait seule chaque matin vers 6 h (heure du Maroc).",
];

export type VueMetaProps = {
  modifiable: boolean;
  scriptManquant: boolean;
  tokenPresent: boolean;
  comptePresent: string | null; // « act_…1234 » ou null si absent / invalide
  periode: 7 | 30;
  duPeriode: string;
  jourRef: string;
  devise: string;
  comparable: boolean;
  serie: { jour: string; donnee: boolean; ind: Indicateurs }[];
  classement: TopAnnonce[];
  campagnes: { nom: string; ind: Indicateurs }[];
  totalPeriode: Indicateurs;
  synchros: Synchro[] | null;
  maintenant: Date;
};

export function VueMeta({ modifiable, scriptManquant, tokenPresent, comptePresent, periode, duPeriode, jourRef, devise, comparable, serie, classement, campagnes, totalPeriode, synchros, maintenant }: VueMetaProps) {
  const derniere = synchros?.[0];
  return (
    <div className="space-y-8">
      {scriptManquant ? <Notice ton="danger">Le script 0020_meta_ads.sql n&apos;a pas encore été exécuté dans Supabase (SQL Editor) : les écrans ci-dessous sont vides tant qu&apos;il n&apos;est pas passé.</Notice> : null}

      {/* Connexion */}
      <section aria-labelledby="t-connexion" className="space-y-3">
        <h2 id="t-connexion" className="font-display text-xl font-semibold tracking-tight">
          Connexion à Meta Ads
        </h2>
        <Card className="space-y-4 p-4 md:p-5">
          <ul className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
            <li className="flex items-center justify-between gap-3">
              <span className="text-ink-2">Jeton Meta (META_ADS_ACCESS_TOKEN)</span>
              <Badge ton={tokenPresent ? "ok" : "danger"}>{tokenPresent ? "présent" : "absent"}</Badge>
            </li>
            <li className="flex items-center justify-between gap-3">
              <span className="text-ink-2">Compte publicitaire (META_AD_ACCOUNT_ID)</span>
              <Badge ton={comptePresent ? "ok" : "danger"}>{comptePresent ?? "absent ou invalide"}</Badge>
            </li>
            <li className="flex items-center justify-between gap-3">
              <span className="text-ink-2">Dernière mise à jour</span>
              <span className="text-right">{derniere ? `${formatDateHeure(derniere.debut)} (${ilYa(new Date(derniere.debut), maintenant)})` : "jamais"}</span>
            </li>
            <li className="flex items-center justify-between gap-3">
              <span className="text-ink-2">Mise à jour automatique</span>
              <span className="text-right">chaque matin vers 6 h</span>
            </li>
          </ul>
          {derniere?.statut === "erreur" ? <Notice ton="danger">{derniere.erreur || "La dernière mise à jour a échoué."}</Notice> : null}
          <BoutonsMeta modifiable={modifiable} />
          <details className="rounded-xl border border-line bg-sunken/50 p-4">
            <summary className="cursor-pointer text-sm font-medium">Comment connecter Meta Ads (une seule fois, environ 10 minutes)</summary>
            <ol className="mt-3 list-decimal space-y-2 pl-5 text-sm text-pretty text-ink-2">
              {GUIDE.map((g) => (
                <li key={g}>{g}</li>
              ))}
            </ol>
            <p className="mt-3 text-sm text-ink-3 text-pretty">Le jeton ne permet que de lire : l&apos;application ne peut ni créer, ni modifier, ni mettre en pause une publicité. Si Meta refuse la connexion, « Tester la connexion » affiche la cause exacte (code et message de Meta).</p>
          </details>
        </Card>
      </section>

      {/* Jour par jour */}
      <section aria-labelledby="t-jours" className="space-y-3">
        <h2 id="t-jours" className="font-display text-xl font-semibold tracking-tight">
          Jour par jour
        </h2>
        <Card className="overflow-x-auto">
          <table className="w-full min-w-[34rem] text-left text-sm">
            <thead className="border-b border-line text-ink-3">
              <tr>
                <th className="px-4 py-2.5 font-medium">Jour</th>
                <th className="px-3 py-2.5 text-right font-medium">Dépensé</th>
                <th className="px-3 py-2.5 text-right font-medium">Leads</th>
                <th className="px-3 py-2.5 text-right font-medium">CPL</th>
                <th className="px-3 py-2.5 text-right font-medium">Impressions</th>
                <th className="px-4 py-2.5 text-right font-medium">CTR lien</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {serie.map((j) => (
                <tr key={j.jour} className={cn(!j.donnee && "text-ink-3")}>
                  <td className="px-4 py-2 whitespace-nowrap">{formatJour(j.jour)}</td>
                  {j.donnee ? (
                    <>
                      <td className="num px-3 py-2 text-right">{formatDevise(j.ind.depenses, devise)}</td>
                      <td className="num px-3 py-2 text-right font-medium">{formatEntier(j.ind.leads)}</td>
                      <td className="num px-3 py-2 text-right">{j.ind.cpl === null ? "—" : formatDevise(j.ind.cpl, devise)}</td>
                      <td className="num px-3 py-2 text-right">{formatEntier(j.ind.impressions)}</td>
                      <td className="num px-4 py-2 text-right">{formatPourcent(j.ind.ctr)}</td>
                    </>
                  ) : (
                    <td colSpan={5} className="px-3 py-2 text-right">
                      pas de donnée
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      </section>

      {/* Publicités */}
      <section aria-labelledby="t-pubs" className="space-y-3">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 id="t-pubs" className="font-display text-xl font-semibold tracking-tight">
              Publicités
            </h2>
            <p className="text-sm text-ink-2">
              {periode} derniers jours (du {formatJour(duPeriode)} au {formatJour(jourRef)}) · total {formatDevise(totalPeriode.depenses, devise)}, {formatEntier(totalPeriode.leads)} lead{totalPeriode.leads > 1 ? "s" : ""}, CPL {totalPeriode.cpl === null ? "—" : formatDevise(totalPeriode.cpl, devise)}
            </p>
          </div>
          <nav aria-label="Période" className="flex gap-1.5">
            {[7, 30].map((p) => (
              <Link key={p} href={`/marketing/meta?periode=${p}`} aria-current={periode === p ? "true" : undefined} className={cn("press rounded-full border px-3.5 py-1.5 text-sm font-medium", periode === p ? "border-wine-600 bg-wine-600 text-white" : "border-line-strong bg-surface text-ink-2 hover:bg-sunken")}>
                {p} jours
              </Link>
            ))}
          </nav>
        </div>
        {!comparable ? <Notice ton="info">La devise du compte Meta diffère de celle des réglages de Creative Intelligence : les verdicts sont désactivés tant que les réglages ne sont pas mis à jour.</Notice> : null}
        {classement.length ? (
          <Card className="overflow-x-auto">
            <table className="w-full min-w-[40rem] text-left text-sm">
              <thead className="border-b border-line text-ink-3">
                <tr>
                  <th className="px-4 py-2.5 font-medium">Publicité</th>
                  <th className="px-3 py-2.5 text-right font-medium">Dépensé</th>
                  <th className="px-3 py-2.5 text-right font-medium">Leads</th>
                  <th className="px-3 py-2.5 text-right font-medium">CPL</th>
                  <th className="px-3 py-2.5 text-right font-medium">CTR lien</th>
                  <th className="px-4 py-2.5 font-medium">Verdict</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {classement.map((a) => (
                  <tr key={a.adId}>
                    <td className="px-4 py-2.5">
                      <div className="flex items-center gap-3">
                        <Vignette url={a.miniature} className="h-12 w-12" />
                        <div className="min-w-0">
                          <p className="max-w-[18rem] truncate font-medium" title={a.nom}>
                            {a.nom}
                          </p>
                          <p className="max-w-[18rem] truncate text-[0.8rem] text-ink-3" title={a.campagne}>
                            {a.campagne || "Sans campagne"}
                            {a.statut ? ` · ${STATUTS_DIFFUSION[a.statut] ?? a.statut}` : ""}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className="num px-3 py-2.5 text-right">{formatDevise(a.ind.depenses, devise)}</td>
                    <td className="num px-3 py-2.5 text-right font-medium">{formatEntier(a.ind.leads)}</td>
                    <td className="num px-3 py-2.5 text-right">{a.ind.cpl === null ? "—" : formatDevise(a.ind.cpl, devise)}</td>
                    <td className="num px-3 py-2.5 text-right">{formatPourcent(a.ind.ctr)}</td>
                    <td className="px-4 py-2.5">
                      <span className="flex flex-wrap gap-1.5">
                        <BadgeAvis avis={a.avis} />
                        {a.provisoire && a.ind.leads > 0 ? <Badge>indicatif</Badge> : null}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
        ) : (
          <Card className="p-4 text-sm text-ink-2">Aucune donnée de publicité sur cette période. Lancez « Actualiser maintenant » une fois la connexion testée.</Card>
        )}
        <p className="text-sm text-ink-3 text-pretty">
          Les verdicts (Continuer, Tester une nouvelle image, Mettre en pause) viennent des seuils de <Link href="/marketing/creative" className="font-medium text-wine-700 underline-offset-4 hover:underline">Creative Intelligence</Link> (CPL cible, minimums de leads et d&apos;impressions). Ce sont des suggestions : rien n&apos;est modifié dans Meta.
        </p>
      </section>

      {/* Campagnes */}
      {campagnes.length ? (
        <section aria-labelledby="t-campagnes" className="space-y-3">
          <h2 id="t-campagnes" className="font-display text-xl font-semibold tracking-tight">
            Campagnes ({periode} jours)
          </h2>
          <Card className="overflow-x-auto">
            <table className="w-full min-w-[30rem] text-left text-sm">
              <thead className="border-b border-line text-ink-3">
                <tr>
                  <th className="px-4 py-2.5 font-medium">Campagne</th>
                  <th className="px-3 py-2.5 text-right font-medium">Dépensé</th>
                  <th className="px-3 py-2.5 text-right font-medium">Leads</th>
                  <th className="px-4 py-2.5 text-right font-medium">CPL</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {campagnes.map((c) => (
                  <tr key={c.nom}>
                    <td className="px-4 py-2.5 font-medium">{c.nom}</td>
                    <td className="num px-3 py-2.5 text-right">{formatDevise(c.ind.depenses, devise)}</td>
                    <td className="num px-3 py-2.5 text-right">{formatEntier(c.ind.leads)}</td>
                    <td className="num px-4 py-2.5 text-right">{c.ind.cpl === null ? "—" : formatDevise(c.ind.cpl, devise)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
        </section>
      ) : null}

      {/* Historique */}
      {synchros?.length ? (
        <section aria-labelledby="t-histo" className="space-y-3">
          <h2 id="t-histo" className="font-display text-xl font-semibold tracking-tight">
            Historique des mises à jour
          </h2>
          <ul className="space-y-2">
            {synchros.map((s) => {
              const st = STATUTS_SYNCHRO[s.statut] ?? { label: s.statut, ton: "neutre" as const };
              return (
                <li key={s.id}>
                  <Card className="p-3.5 text-sm">
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                      <span className="font-medium">{formatDateHeure(s.debut)}</span>
                      <Badge ton={st.ton}>{st.label}</Badge>
                      <span className="text-ink-3">{s.declencheur === "cron" ? "automatique" : "manuelle"}</span>
                      {s.statut !== "erreur" && s.statut !== "en_cours" ? (
                        <span className="num text-ink-3">
                          {s.lignes} ligne{s.lignes > 1 ? "s" : ""} · {s.annonces} publicité{s.annonces > 1 ? "s" : ""}
                          {s.ignorees ? ` · ${s.ignorees} ignorée${s.ignorees > 1 ? "s" : ""}` : ""}
                        </span>
                      ) : null}
                    </div>
                    {s.erreur ? <p className="mt-1.5 text-danger text-pretty">{s.erreur}</p> : null}
                    {s.avertissements.length ? (
                      <ul className="mt-1.5 list-disc space-y-0.5 pl-5 text-ink-2">
                        {s.avertissements.map((a) => (
                          <li key={a}>{a}</li>
                        ))}
                      </ul>
                    ) : null}
                  </Card>
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
