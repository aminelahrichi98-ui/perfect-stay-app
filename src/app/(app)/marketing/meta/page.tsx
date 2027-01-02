import { exigerAcces, peutModifier } from "@/lib/auth";
import { REGLAGES_DEPART, totaliser, indicateurs } from "@/lib/creative";
import { ajouterJours, aujourdhui } from "@/lib/dates";
import { classerAnnonces, classerCampagnes, serieJournaliere } from "@/lib/meta-ads";
import { configMetaDepuisEnv } from "@/lib/meta-ads-serveur";
import { chargerReglages } from "../creative/donnees";
import { chargerDetail, chargerRapport, chargerSynchros } from "./donnees";
import { VueMeta } from "./vue";

export const metadata = { title: "Meta Ads" };
export const maxDuration = 60;

export default async function PageMeta({ searchParams }: { searchParams: Promise<{ periode?: string }> }) {
  const u = await exigerAcces("marketing");
  const sp = await searchParams;
  const periode: 7 | 30 = sp.periode === "30" ? 30 : 7;

  const [etat, synchros] = await Promise.all([chargerRapport(), chargerSynchros()]);
  const reglages = await chargerReglages().catch(() => REGLAGES_DEPART);
  const jourRef = etat.etat === "ok" ? etat.jour : ajouterJours(aujourdhui(), -1);
  const devise = etat.etat === "ok" ? etat.rapport.devise : reglages.devise;
  const comparable = etat.etat === "ok" ? etat.rapport.comparable : true;
  const detail = etat.etat === "script" ? { lignes: [], annonces: {} } : await chargerDetail(jourRef, ajouterJours(jourRef, -29)).catch(() => ({ lignes: [], annonces: {} }));

  const config = configMetaDepuisEnv();
  const duPeriode = ajouterJours(jourRef, -(periode - 1));
  const lignesPeriode = detail.lignes.filter((l) => l.jour >= duPeriode);

  return (
    <VueMeta
      modifiable={peutModifier(u, "marketing")}
      scriptManquant={etat.etat === "script"}
      tokenPresent={Boolean(process.env.META_ADS_ACCESS_TOKEN?.trim())}
      comptePresent={config.ok ? config.config.compte.replace(/^act_(\d*)(\d{4})$/, "act_…$2") : null}
      periode={periode}
      duPeriode={duPeriode}
      jourRef={jourRef}
      devise={devise}
      comparable={comparable}
      serie={serieJournaliere(detail.lignes, ajouterJours(jourRef, -13), jourRef)}
      classement={classerAnnonces(lignesPeriode, detail.annonces, reglages, comparable)}
      campagnes={classerCampagnes(lignesPeriode, detail.annonces)}
      totalPeriode={indicateurs(totaliser(lignesPeriode))}
      synchros={synchros}
      maintenant={new Date()}
    />
  );
}
