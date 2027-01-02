/*
  Client de l'API Marketing de Meta (Graph API) : LECTURE SEULE.
  - Aucune écriture : seules des requêtes GET sont émises (aucune création, modification, pause ni dépense).
  - Ce fichier ne lit aucune variable d'environnement : la configuration lui est passée, ce qui le rend testable
    avec un faux serveur. Il ne doit être importé que par du code serveur (le jeton ne quitte jamais le serveur).
  - Le jeton n'apparaît dans aucun message d'erreur ; les erreurs de Meta sont expliquées en français avec leur code.
*/
import { createHmac } from "node:crypto";
import { expliquerErreurMeta, urlSuivanteAutorisee, type ErreurMetaDetail } from "./meta-ads.ts";

/** Version de l'API Meta utilisée (annoncée en juillet 2026 ; Meta garantit chaque version au moins deux ans). */
export const VERSION_GRAPH_ADS = "v26.0";

export type ConfigMeta = { token: string; compte: string; version: string; secretApp: string | null };

export class ErreurMeta extends Error {
  detail: ErreurMetaDetail;
  trace: string | null;
  constructor(detail: ErreurMetaDetail, trace: string | null) {
    super(expliquerErreurMeta(detail));
    this.name = "ErreurMeta";
    this.detail = detail;
    this.trace = trace;
  }
}

export type CompteMeta = { nom: string; devise: string; fuseau: string | null; etat: number | null };
export type AnnonceMeta = { adId: string; nom: string; statut: string; ensembleId: string; ensembleNom: string; campagneId: string; campagneNom: string; miniature: string };

type Options = { fetch?: typeof fetch; attendre?: (ms: number) => Promise<void> };
type Lecture = { ok: true; json: unknown } | { ok: false; erreur: ErreurMeta; transitoire: boolean };

const CODES_TRANSITOIRES = [1, 2, 4, 17, 32, 341, 613];
const texte = (v: unknown, max = 200) => (typeof v === "string" || typeof v === "number" ? String(v).trim().slice(0, max) : "");
const https = (v: unknown) => (typeof v === "string" && /^https:\/\//.test(v) ? v.slice(0, 1500) : "");

export const CHAMPS_INSIGHTS = "ad_id,ad_name,adset_id,adset_name,campaign_id,campaign_name,spend,impressions,inline_link_clicks,actions,date_start,date_stop";

export function creerClientMeta(config: ConfigMeta, options: Options = {}) {
  const lancerFetch = options.fetch ?? fetch;
  const attendre = options.attendre ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  let avecPreuve = false;

  const preuve = () => createHmac("sha256", config.secretApp ?? "").update(config.token).digest("hex");

  function construire(chemin: string, params: Record<string, string>): URL {
    const url = new URL(`https://graph.facebook.com/${config.version}/${chemin}`);
    for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
    url.searchParams.set("access_token", config.token);
    if (avecPreuve) url.searchParams.set("appsecret_proof", preuve());
    return url;
  }

  async function tenter(url: URL): Promise<Lecture> {
    let reponse: Response;
    try {
      reponse = await lancerFetch(url.toString(), { cache: "no-store", signal: AbortSignal.timeout(20_000) });
    } catch (e) {
      // le nom de l'erreur seulement : un message d'erreur réseau pourrait contenir l'adresse, donc le jeton
      return { ok: false, transitoire: true, erreur: new ErreurMeta({ status: 0, code: null, sousCode: null, message: e instanceof Error ? e.name : "erreur réseau" }, null) };
    }
    let json: unknown = null;
    try {
      json = await reponse.json();
    } catch {
      json = null;
    }
    const err = (json as { error?: { message?: unknown; code?: unknown; error_subcode?: unknown; fbtrace_id?: unknown } } | null)?.error;
    if (reponse.ok && !err) return { ok: true, json };
    const detail: ErreurMetaDetail = {
      status: reponse.status,
      code: typeof err?.code === "number" ? err.code : null,
      sousCode: typeof err?.error_subcode === "number" ? err.error_subcode : null,
      message: texte(err?.message, 400) || reponse.statusText || "réponse sans détail",
    };
    return { ok: false, transitoire: detail.status >= 500 || CODES_TRANSITOIRES.includes(detail.code ?? -1), erreur: new ErreurMeta(detail, texte(err?.fbtrace_id, 40) || null) };
  }

  /** Une requête avec jusqu'à 3 essais pour les erreurs passagères, et la « preuve de clé secrète » si Meta l'exige. */
  async function lire(chemin: string, params: Record<string, string>, suite?: string): Promise<unknown> {
    let derniere: ErreurMeta | null = null;
    for (let essai = 0; essai < 3; essai++) {
      const url = suite ? new URL(suite) : construire(chemin, params);
      const r = await tenter(url);
      if (r.ok) return r.json;
      derniere = r.erreur;
      if (!avecPreuve && config.secretApp && /appsecret_proof/i.test(r.erreur.detail.message)) {
        avecPreuve = true;
        if (suite) suite = undefined; // la page suivante est reconstruite depuis le début avec la preuve
        continue;
      }
      if (!r.transitoire) throw r.erreur;
      if (essai < 2) await attendre(1500 * (essai + 1));
    }
    throw derniere!;
  }

  /** Lit toutes les pages d'une liste (au plus `max`), en ne suivant que des adresses de Meta. */
  async function pages(chemin: string, params: Record<string, string>, max = 20): Promise<{ donnees: unknown[]; tronque: boolean }> {
    const donnees: unknown[] = [];
    let suite: string | undefined;
    for (let p = 0; p < max; p++) {
      const json = (await lire(chemin, params, suite)) as { data?: unknown; paging?: { next?: unknown } };
      if (Array.isArray(json.data)) donnees.push(...json.data);
      const prochaine = typeof json.paging?.next === "string" ? json.paging.next : "";
      if (!prochaine) return { donnees, tronque: false };
      if (!urlSuivanteAutorisee(prochaine)) return { donnees, tronque: true };
      suite = prochaine;
    }
    return { donnees, tronque: true };
  }

  return {
    /** Nom, devise et fuseau du compte publicitaire (Meta découpe les journées selon ce fuseau). */
    async compte(): Promise<CompteMeta> {
      const j = (await lire(config.compte, { fields: "name,currency,timezone_name,account_status" })) as Record<string, unknown>;
      const devise = texte(j.currency, 3).toUpperCase();
      if (!/^[A-Z]{3}$/.test(devise)) throw new ErreurMeta({ status: 200, code: null, sousCode: null, message: "Meta n'a pas indiqué la devise du compte publicitaire." }, null);
      return { nom: texte(j.name), devise, fuseau: texte(j.timezone_name, 60) || null, etat: typeof j.account_status === "number" ? j.account_status : null };
    },

    /** Une ligne par publicité et par jour entre `du` et `au` (inclus). */
    async insights(du: string, au: string) {
      return pages(`${config.compte}/insights`, { level: "ad", time_increment: "1", time_range: JSON.stringify({ since: du, until: au }), fields: CHAMPS_INSIGHTS, limit: "500" });
    },

    /** Les publicités du compte : nom, campagne, ensemble, état de diffusion, image. */
    async annonces(): Promise<{ annonces: AnnonceMeta[]; tronque: boolean }> {
      const { donnees, tronque } = await pages(`${config.compte}/ads`, { fields: "id,name,effective_status,adset{id,name},campaign{id,name},creative{thumbnail_url,image_url}", limit: "200" }, 10);
      const annonces: AnnonceMeta[] = [];
      for (const brut of donnees) {
        const a = brut as { id?: unknown; name?: unknown; effective_status?: unknown; adset?: { id?: unknown; name?: unknown }; campaign?: { id?: unknown; name?: unknown }; creative?: { thumbnail_url?: unknown; image_url?: unknown } };
        const adId = texte(a.id, 30);
        if (!/^\d{6,25}$/.test(adId)) continue;
        annonces.push({
          adId,
          nom: texte(a.name),
          statut: texte(a.effective_status, 40),
          ensembleId: texte(a.adset?.id, 30),
          ensembleNom: texte(a.adset?.name),
          campagneId: texte(a.campaign?.id, 30),
          campagneNom: texte(a.campaign?.name),
          miniature: https(a.creative?.image_url) || https(a.creative?.thumbnail_url),
        });
      }
      return { annonces, tronque };
    },

    /** Totaux des 7 derniers jours du compte avec tous les types d'action reçus (pour le test de connexion). */
    async resumeSeptJours(): Promise<unknown[]> {
      const j = (await lire(`${config.compte}/insights`, { level: "account", date_preset: "last_7d", fields: "spend,impressions,inline_link_clicks,actions" })) as { data?: unknown };
      return Array.isArray(j.data) ? j.data : [];
    },
  };
}

export type ClientMeta = ReturnType<typeof creerClientMeta>;
