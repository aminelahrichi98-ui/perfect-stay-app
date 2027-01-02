import "server-only";
import { REGLAGES_DEPART, sortDeLaLigne, type PeriodeExistante, type Reglages } from "@/lib/creative";
import { ajouterJours, moisDe, premierDuMois, type Jour } from "@/lib/dates";
import { analyserRapport } from "@/lib/meta-ads-ia";
import { creerClientMeta, ErreurMeta, VERSION_GRAPH_ADS, type AnnonceMeta, type ConfigMeta } from "@/lib/meta-ads-api";
import { compterLeads, construireRapport, fenetreSynchro, jourDuCompte, lireInsight, normaliserCompte, resumerActions, type AnalyseClaude, type AnnonceInfo, type LigneInsight, type LigneJour } from "@/lib/meta-ads";
import { createAdminClient } from "@/lib/supabase/admin";

/*
  Mise à jour de Meta Ads (lecture seule) : lit les 14 derniers jours chez Meta, range les chiffres par publicité et par jour
  dans « ci_performances » (la table de Creative Intelligence), met à jour les informations des publicités, calcule le rapport
  du matin et demande son commentaire à Claude. Appelée chaque matin par la tâche planifiée, ou à la main depuis la page.
  Idempotente : relancer ne double jamais une dépense (une ligne par publicité et par jour).
*/

type Admin = ReturnType<typeof createAdminClient>;

const tableAbsente = (e: { code?: string; message?: string } | null) => Boolean(e && (e.code === "42P01" || e.code === "PGRST205" || /meta_(rapports|synchros|annonces)/.test(e.message ?? "") && /not find|does not exist/i.test(e.message ?? "")));

export type VariablesMeta = { ok: true; config: ConfigMeta } | { ok: false; manque: string[] };

/** Variables d'environnement (Vercel) : jamais lues côté navigateur. */
export function configMetaDepuisEnv(): VariablesMeta {
  const manque: string[] = [];
  const token = process.env.META_ADS_ACCESS_TOKEN?.trim() ?? "";
  if (!token) manque.push("META_ADS_ACCESS_TOKEN");
  const brut = process.env.META_AD_ACCOUNT_ID;
  const compte = normaliserCompte(brut);
  if (!compte) manque.push(brut?.trim() ? "META_AD_ACCOUNT_ID (valeur invalide : uniquement des chiffres, avec ou sans « act_ »)" : "META_AD_ACCOUNT_ID");
  if (manque.length || !compte) return { ok: false, manque };
  const version = /^v\d+\.\d+$/.test(process.env.META_GRAPH_VERSION?.trim() ?? "") ? process.env.META_GRAPH_VERSION!.trim() : VERSION_GRAPH_ADS;
  return { ok: true, config: { token, compte, version, secretApp: process.env.META_APP_SECRET?.trim() || null } };
}

async function lireReglages(admin: Admin): Promise<Reglages> {
  const { data } = await admin.from("ci_reglages").select("devise, budget_mensuel, cpl_cible, cpl_confirme, impressions_min, leads_min, ctr_min, tolerance").maybeSingle();
  if (!data) return REGLAGES_DEPART;
  return { devise: data.devise, budgetMensuel: Number(data.budget_mensuel), cplCible: Number(data.cpl_cible), cplConfirme: data.cpl_confirme, impressionsMin: data.impressions_min, leadsMin: data.leads_min, ctrMin: Number(data.ctr_min), tolerance: Number(data.tolerance) };
}

/** Lit toutes les lignes d'une requête, 1000 par 1000 (limite de l'interface de la base). */
async function toutLire<T>(page: (de: number, a: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>): Promise<T[]> {
  const sortie: T[] = [];
  for (let de = 0; de < 50_000; de += 1000) {
    const { data, error } = await page(de, de + 999);
    if (error) throw new Error(`Lecture de la base impossible : ${error.message}`);
    sortie.push(...(data ?? []));
    if ((data ?? []).length < 1000) break;
  }
  return sortie;
}

/** Les lignes journalières (une publicité, un jour) entre deux jours. Les totaux importés à la main sur plusieurs jours sont ignorés ici. */
export async function lireLignesJournalieres(admin: Admin, du: Jour, au: Jour): Promise<LigneJour[]> {
  const lignes = await toutLire<{ meta_ad_id: string; date_debut: string; date_fin: string; depenses: number | string; impressions: number; clics: number; leads: number }>((de, a) =>
    admin.from("ci_performances").select("meta_ad_id, date_debut, date_fin, depenses, impressions, clics, leads").gte("date_debut", du).lte("date_fin", au).order("date_debut").order("meta_ad_id").range(de, a),
  );
  return lignes.filter((l) => l.date_debut === l.date_fin).map((l) => ({ metaAdId: l.meta_ad_id, jour: l.date_debut, depenses: Number(l.depenses), impressions: l.impressions, clics: l.clics, leads: l.leads }));
}

export async function lireInfosAnnonces(admin: Admin): Promise<Record<string, AnnonceInfo>> {
  const lignes = await toutLire<{ meta_ad_id: string; nom: string; campagne_nom: string; ensemble_nom: string; statut: string; miniature_url: string }>((de, a) =>
    admin.from("meta_annonces").select("meta_ad_id, nom, campagne_nom, ensemble_nom, statut, miniature_url").order("meta_ad_id").range(de, a),
  );
  return Object.fromEntries(lignes.map((l) => [l.meta_ad_id, { nom: l.nom, campagne: l.campagne_nom, ensemble: l.ensemble_nom, statut: l.statut, miniature: l.miniature_url }]));
}

/** Empreinte stable d'un objet (clés triées) : compare un rapport recalculé à celui déjà enregistré. */
const empreinte = (v: unknown): string => JSON.stringify(v, (_k, x) => (x && typeof x === "object" && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => a.localeCompare(b))) : x));

async function leadsCrm(admin: Admin, du: Jour, au: Jour): Promise<number | null> {
  const { count, error } = await admin.from("crm_leads").select("id", { count: "exact", head: true }).eq("source", "meta").gte("created_at", `${du}T00:00:00Z`).lt("created_at", `${ajouterJours(au, 1)}T00:00:00Z`);
  return error ? null : (count ?? 0);
}

export type ResultatSynchro = { ok: true; jour: Jour; lignes: number; annonces: number; ignorees: number; avertissements: string[]; commentaire: "ok" | "erreur"; erreurCommentaire: string } | { ok: false; erreur: string };

class ErreurSynchro extends Error {}

export async function synchroniser(opts: { declencheur: "cron" | "manuel"; utilisateurId?: string }): Promise<ResultatSynchro> {
  const admin = createAdminClient();

  const recent = new Date(Date.now() - 10 * 60_000).toISOString();
  const { data: enCours, error: eVerrou } = await admin.from("meta_synchros").select("id").eq("statut", "en_cours").gte("debut", recent).limit(1);
  if (eVerrou) return { ok: false, erreur: tableAbsente(eVerrou) ? "Le script 0020_meta_ads.sql n'a pas encore été exécuté dans Supabase." : "Le journal des mises à jour n'a pas pu être lu." };
  if (enCours?.length) return { ok: false, erreur: "Une mise à jour est déjà en cours : réessayez dans quelques minutes." };
  const { data: journal, error: eJournal } = await admin.from("meta_synchros").insert({ declencheur: opts.declencheur, created_by: opts.utilisateurId ?? null }).select("id").single();
  if (eJournal || !journal) return { ok: false, erreur: "Le journal des mises à jour n'a pas pu être créé." };
  const terminer = (champs: Record<string, unknown>) => admin.from("meta_synchros").update({ fin: new Date().toISOString(), ...champs }).eq("id", journal.id);

  try {
    const v = configMetaDepuisEnv();
    if (!v.ok) throw new ErreurSynchro(`Connexion Meta non configurée. Variables à ajouter dans Vercel : ${v.manque.join(", ")}.`);
    const client = creerClientMeta(v.config);
    const compte = await client.compte();
    const aujourdhuiCompte = jourDuCompte(new Date(), compte.fuseau);
    const { du, au } = fenetreSynchro(aujourdhuiCompte);

    const [insights, annoncesMeta] = await Promise.all([client.insights(du, au), client.annonces()]);
    const avertissements: string[] = [];
    if (insights.tronque) avertissements.push("Meta a renvoyé plus de pages que prévu : une partie des lignes n'a pas été lue.");
    if (annoncesMeta.tronque) avertissements.push("La liste des publicités est trop longue : certaines images ou noms peuvent manquer.");

    const lignes: LigneInsight[] = [];
    const raisons: string[] = [];
    let illisibles = 0;
    for (const brut of insights.donnees) {
      const l = lireInsight(brut);
      if (l.ok) lignes.push(l.ligne);
      else {
        illisibles++;
        if (raisons.length < 3) raisons.push(l.raison);
      }
    }
    if (illisibles) avertissements.push(`${illisibles} ligne${illisibles > 1 ? "s" : ""} illisible${illisibles > 1 ? "s" : ""} ignorée${illisibles > 1 ? "s" : ""} (par exemple : ${raisons.join(" ; ")}).`);
    if (!insights.donnees.length) avertissements.push("Meta n'a renvoyé aucune ligne sur les 14 derniers jours : aucune publicité n'a été diffusée ?");

    const reglages = await lireReglages(admin);
    if (compte.devise !== reglages.devise) avertissements.push(`La devise du compte Meta (${compte.devise}) diffère de celle des réglages de Creative Intelligence (${reglages.devise}) : mettez les réglages à jour pour comparer au CPL cible.`);

    // Jamais deux fois la même dépense : une période importée à la main qui recouvre ces jours reste prioritaire.
    const existantes = await toutLire<{ meta_ad_id: string; date_debut: string; date_fin: string }>((de, a) =>
      admin.from("ci_performances").select("meta_ad_id, date_debut, date_fin").lte("date_debut", au).gte("date_fin", du).order("meta_ad_id").order("date_debut").range(de, a),
    );
    const parAnnonceExistante = new Map<string, PeriodeExistante[]>();
    for (const e of existantes) parAnnonceExistante.set(e.meta_ad_id, [...(parAnnonceExistante.get(e.meta_ad_id) ?? []), { adId: e.meta_ad_id, debut: e.date_debut, fin: e.date_fin }]);
    const maintenant = new Date().toISOString();
    const aEcrire: Record<string, unknown>[] = [];
    let chevauchees = 0;
    for (const l of lignes) {
      if (sortDeLaLigne({ adId: l.adId, debut: l.jour, fin: l.jour }, parAnnonceExistante.get(l.adId) ?? []) === "chevauchement") {
        chevauchees++;
        continue;
      }
      aEcrire.push({ meta_ad_id: l.adId, nom_annonce: l.nom, date_debut: l.jour, date_fin: l.jour, depenses: l.depenses, impressions: l.impressions, clics: l.clics, leads: l.leads, devise: compte.devise, updated_at: maintenant });
    }
    if (chevauchees) avertissements.push(`${chevauchees} ligne${chevauchees > 1 ? "s" : ""} ignorée${chevauchees > 1 ? "s" : ""} : une période importée à la main (CSV) recouvre déjà ces jours.`);
    for (let i = 0; i < aEcrire.length; i += 500) {
      const { error } = await admin.from("ci_performances").upsert(aEcrire.slice(i, i + 500), { onConflict: "meta_ad_id,date_debut,date_fin" });
      if (error) throw new ErreurSynchro(`Écriture des performances impossible : ${error.message}`);
    }

    // Informations des publicités : la liste de Meta, complétée par les noms vus dans les chiffres ; une image déjà connue n'est pas effacée.
    const avant = await lireInfosAnnonces(admin);
    const listeMeta = new Map<string, AnnonceMeta>(annoncesMeta.annonces.map((a) => [a.adId, a]));
    const vues = new Map<string, LigneInsight>();
    for (const l of lignes) vues.set(l.adId, l);
    const ids = new Set([...listeMeta.keys(), ...vues.keys()]);
    const infos = [...ids].map((id) => {
      const m = listeMeta.get(id);
      const l = vues.get(id);
      const ancien = avant[id];
      return {
        meta_ad_id: id,
        nom: m?.nom || l?.nom || ancien?.nom || "",
        campagne_id: m?.campagneId || l?.campagneId || "",
        campagne_nom: m?.campagneNom || l?.campagneNom || ancien?.campagne || "",
        ensemble_id: m?.ensembleId || l?.ensembleId || "",
        ensemble_nom: m?.ensembleNom || l?.ensembleNom || ancien?.ensemble || "",
        statut: m?.statut || ancien?.statut || "",
        miniature_url: m?.miniature || ancien?.miniature || "",
        maj_le: maintenant,
      };
    });
    for (let i = 0; i < infos.length; i += 500) {
      const { error } = await admin.from("meta_annonces").upsert(infos.slice(i, i + 500), { onConflict: "meta_ad_id" });
      if (error) throw new ErreurSynchro(`Écriture des publicités impossible : ${error.message}`);
    }

    // Rapport du matin : hier, dans le fuseau du compte
    const jour = ajouterJours(aujourdhuiCompte, -1);
    const debutRapport = [premierDuMois(moisDe(jour)), ajouterJours(jour, -13)].sort()[0];
    const [lignesJour, annoncesInfo, crm7] = await Promise.all([lireLignesJournalieres(admin, debutRapport, jour), lireInfosAnnonces(admin), leadsCrm(admin, ajouterJours(jour, -6), jour)]);
    const rapport = construireRapport({ jour, lignes: lignesJour, annonces: annoncesInfo, reglages, deviseCompte: compte.devise, leadsCrm7: crm7 });

    const { data: existant } = await admin.from("meta_rapports").select("contenu, commentaire, modele").eq("jour", jour).maybeSingle();
    const identique = Boolean(existant && empreinte(existant.contenu) === empreinte(rapport));
    let analyse: AnalyseClaude | null = (existant?.commentaire as AnalyseClaude | null) ?? null;
    let modele = existant?.modele ?? "";
    let erreurCommentaire = "";
    if (!(identique && analyse)) {
      const c = await analyserRapport(rapport);
      if (c.ok) {
        analyse = c.analyse;
        modele = c.modele;
      } else {
        erreurCommentaire = c.erreur;
        if (!identique) analyse = null; // un ancien commentaire ne doit pas accompagner de nouveaux chiffres
      }
    }
    const { error: eRapport } = await admin.from("meta_rapports").upsert({ jour, contenu: rapport, commentaire: analyse, modele, commentaire_erreur: erreurCommentaire, maj_le: new Date().toISOString() }, { onConflict: "jour" });
    if (eRapport) throw new ErreurSynchro(`Enregistrement du rapport impossible : ${eRapport.message}`);

    await terminer({ statut: avertissements.length ? "partiel" : "ok", du, au, lignes: aEcrire.length, annonces: infos.length, ignorees: illisibles + chevauchees, avertissements });
    return { ok: true, jour, lignes: aEcrire.length, annonces: infos.length, ignorees: illisibles + chevauchees, avertissements, commentaire: analyse ? "ok" : "erreur", erreurCommentaire };
  } catch (e) {
    const message = e instanceof ErreurMeta || e instanceof ErreurSynchro ? e.message : e instanceof Error ? `Erreur inattendue : ${e.message}` : "Erreur inattendue.";
    await terminer({ statut: "erreur", erreur: message.slice(0, 900) });
    return { ok: false, erreur: message };
  }
}

/* ---------------------------------------------------------------------------------------------
   Test de connexion : montre exactement ce que répond Meta, étape par étape
--------------------------------------------------------------------------------------------- */

export type EtapeDiagnostic = { nom: string; ok: boolean; detail: string };

export async function diagnostiquer(): Promise<EtapeDiagnostic[]> {
  const etapes: EtapeDiagnostic[] = [];
  const v = configMetaDepuisEnv();
  if (!v.ok) {
    etapes.push({ nom: "Variables dans Vercel", ok: false, detail: `Manquantes ou invalides : ${v.manque.join(", ")}. Après les avoir ajoutées, relancez un déploiement (Deployments > Redeploy).` });
    return etapes;
  }
  etapes.push({ nom: "Variables dans Vercel", ok: true, detail: `Jeton présent (${v.config.token.length} caractères, jamais affiché), compte ${v.config.compte}, version d'API ${v.config.version}${v.config.secretApp ? ", clé secrète de l'application présente" : ""}.` });
  const client = creerClientMeta(v.config);
  const admin = createAdminClient();
  const reglages = await lireReglages(admin).catch(() => REGLAGES_DEPART);

  try {
    const c = await client.compte();
    etapes.push({ nom: "Compte publicitaire", ok: true, detail: `« ${c.nom || "sans nom"} » · devise ${c.devise} · fuseau ${c.fuseau ?? "inconnu"}${c.etat !== null && c.etat !== 1 ? ` · état ${c.etat} (1 = actif)` : ""}.${c.devise !== reglages.devise ? ` Attention : les réglages de Creative Intelligence sont en ${reglages.devise}.` : ""}` });
  } catch (e) {
    etapes.push({ nom: "Compte publicitaire", ok: false, detail: e instanceof ErreurMeta ? e.message : "Erreur inattendue." });
    return etapes;
  }
  try {
    const lignes = await client.resumeSeptJours();
    const types = resumerActions(lignes);
    const l = (lignes[0] ?? {}) as { spend?: string; impressions?: string };
    const retenu = compterLeads((lignes[0] as { actions?: unknown } | undefined)?.actions);
    etapes.push({
      nom: "Chiffres des 7 derniers jours",
      ok: true,
      detail: lignes.length
        ? `Dépensé : ${l.spend ?? "?"} · impressions : ${l.impressions ?? "?"} · leads comptés : ${retenu.leads} (type « ${retenu.type ?? "aucun"} ») · types d'action reçus : ${types.slice(0, 8).map((t) => `${t.type} ${t.total}`).join(", ") || "aucun"}.`
        : "Meta n'a renvoyé aucun chiffre sur 7 jours (aucune publicité diffusée ?).",
    });
  } catch (e) {
    etapes.push({ nom: "Chiffres des 7 derniers jours", ok: false, detail: e instanceof ErreurMeta ? e.message : "Erreur inattendue." });
  }
  try {
    const { annonces } = await client.annonces();
    etapes.push({ nom: "Publicités et images", ok: true, detail: `${annonces.length} publicité${annonces.length > 1 ? "s" : ""} lue${annonces.length > 1 ? "s" : ""}, dont ${annonces.filter((a) => a.miniature).length} avec une image, ${annonces.filter((a) => a.statut === "ACTIVE").length} en diffusion.` });
  } catch (e) {
    etapes.push({ nom: "Publicités et images", ok: false, detail: e instanceof ErreurMeta ? e.message : "Erreur inattendue." });
  }
  const { error } = await admin.from("meta_rapports").select("jour").limit(1);
  etapes.push({ nom: "Base de données (script 0020)", ok: !error, detail: error ? (tableAbsente(error) ? "Le script 0020_meta_ads.sql n'a pas encore été exécuté dans Supabase." : "La table des rapports n'a pas pu être lue.") : "Tables du rapport du matin présentes." });
  etapes.push({ nom: "Commentaire de Claude", ok: Boolean(process.env.ANTHROPIC_API_KEY?.trim()), detail: process.env.ANTHROPIC_API_KEY?.trim() ? `Clé ANTHROPIC_API_KEY présente (modèle ${process.env.MARKETING_IA_MODELE?.trim() || "claude-sonnet-5-5"}).` : "ANTHROPIC_API_KEY absente : les chiffres s'affichent, sans commentaire." });
  return etapes;
}
