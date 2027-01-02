import assert from "node:assert/strict";
import { test } from "node:test";
import type { Reglages } from "./creative.ts";
import {
  classerAnnonces,
  compterLeads,
  construireRapport,
  evolution,
  expliquerErreurMeta,
  fenetreSynchro,
  ilYa,
  jourDuCompte,
  lireAnalyse,
  lireInsight,
  normaliserCompte,
  promptAnalyse,
  resumerActions,
  serieJournaliere,
  urlSuivanteAutorisee,
  type AnnonceInfo,
  type LigneJour,
} from "./meta-ads.ts";

const REGLAGES: Reglages = { devise: "MAD", budgetMensuel: 4000, cplCible: 22, cplConfirme: true, impressionsMin: 1000, leadsMin: 3, ctrMin: 0.8, tolerance: 1.3 };

test("leads : le type « formulaire Meta » est préféré, sinon « lead » ; jamais additionnés", () => {
  assert.deepEqual(compterLeads([{ action_type: "link_click", value: "40" }, { action_type: "lead", value: "9" }, { action_type: "onsite_conversion.lead_grouped", value: "7" }]), { leads: 7, type: "onsite_conversion.lead_grouped" });
  assert.deepEqual(compterLeads([{ action_type: "lead", value: "5" }]), { leads: 5, type: "lead" });
  assert.deepEqual(compterLeads([{ action_type: "link_click", value: "40" }]), { leads: 0, type: null });
  assert.deepEqual(compterLeads(undefined), { leads: 0, type: null });
  assert.deepEqual(compterLeads([{ action_type: "lead", value: "abc" }]), { leads: 0, type: null });
  assert.deepEqual(compterLeads([{ action_type: "onsite_conversion.lead_grouped", value: "x" }, { action_type: "lead", value: "3" }]), { leads: 3, type: "lead" });
});

test("ligne Meta : lecture stricte d'une publicité sur un jour", () => {
  const ok = lireInsight({ ad_id: "120210000000001", ad_name: " Audit gratuit V1 ", adset_id: "55", adset_name: "Casa 30-55", campaign_id: "77", campaign_name: "Audit", date_start: "2026-12-11", date_stop: "2026-12-11", spend: "12.345", impressions: "2310", inline_link_clicks: "41", actions: [{ action_type: "onsite_conversion.lead_grouped", value: "2" }] });
  assert.ok(ok.ok);
  if (ok.ok) assert.deepEqual(ok.ligne, { adId: "120210000000001", nom: "Audit gratuit V1", ensembleId: "55", ensembleNom: "Casa 30-55", campagneId: "77", campagneNom: "Audit", jour: "2026-12-11", depenses: 12.35, impressions: 2310, clics: 41, leads: 2, typeLead: "onsite_conversion.lead_grouped" });
  const sansClics = lireInsight({ ad_id: "120210000000001", date_start: "2026-12-11", date_stop: "2026-12-11", spend: "0", impressions: "0" });
  assert.ok(sansClics.ok && sansClics.ligne.clics === 0 && sansClics.ligne.leads === 0);
  for (const mauvais of [null, "x", {}, { ad_id: "abc", date_start: "2026-12-11", date_stop: "2026-12-11" }, { ad_id: "120210000000001", date_start: "2026-12-11", date_stop: "2026-12-12" }, { ad_id: "120210000000001", date_start: "2026-13-40", date_stop: "2026-13-40" }, { ad_id: "120210000000001", date_start: "2026-12-11", date_stop: "2026-12-11", spend: "abc" }, { ad_id: "120210000000001", date_start: "2026-12-11", date_stop: "2026-12-11", spend: "-3" }]) {
    assert.equal(lireInsight(mauvais).ok, false, JSON.stringify(mauvais));
  }
});

test("types d'action reçus : total par type, du plus fréquent au plus rare", () => {
  assert.deepEqual(resumerActions([{ actions: [{ action_type: "lead", value: "3" }, { action_type: "link_click", value: "50" }] }, { actions: [{ action_type: "lead", value: "2" }] }, { x: 1 }, null]), [{ type: "link_click", total: 50 }, { type: "lead", total: 5 }]);
});

test("jours : le jour du compte suit son fuseau, la fenêtre de mise à jour couvre 14 jours", () => {
  const t = new Date(Date.UTC(2026, 11, 12, 23, 30));
  assert.equal(jourDuCompte(t, "Asia/Tokyo"), "2026-12-13"); // 08h30 le lendemain
  assert.equal(jourDuCompte(t, "America/Los_Angeles"), "2026-12-12"); // 15h30 le même jour
  // fuseau absent ou inconnu : repli sur le fuseau du Maroc, sans erreur
  assert.equal(jourDuCompte(t, "Fuseau/Inconnu"), jourDuCompte(t, "Africa/Casablanca"));
  assert.equal(jourDuCompte(t, null), jourDuCompte(t, "Africa/Casablanca"));
  assert.match(jourDuCompte(t, null), /^\d{4}-\d{2}-\d{2}$/);
  assert.deepEqual(fenetreSynchro("2026-12-12"), { du: "2026-11-29", au: "2026-12-12" });
});

/* ------------------------------ Rapport ------------------------------ */

const REF = "2026-12-11";
const jours = (du: string, au: string) => {
  const r: string[] = [];
  for (let j = new Date(`${du}T00:00:00Z`); j <= new Date(`${au}T00:00:00Z`); j = new Date(j.getTime() + 86_400_000)) r.push(j.toISOString().slice(0, 10));
  return r;
};
const ligne = (metaAdId: string, jour: string, depenses: number, leads: number, impressions = 3000, clics = 60): LigneJour => ({ metaAdId, jour, depenses, impressions, clics, leads });
const ANNONCES: Record<string, AnnonceInfo> = {
  "1111111111": { nom: "Audit gratuit V1", campagne: "Audit gratuit", ensemble: "Casa", statut: "ACTIVE", miniature: "https://exemple.test/a.jpg" },
  "2222222222": { nom: "Rentabilité V2", campagne: "Audit gratuit", ensemble: "Casa", statut: "ACTIVE", miniature: "" },
  "3333333333": { nom: "Avant/Après V1", campagne: "Rentabilité", ensemble: "Rabat", statut: "ACTIVE", miniature: "" },
};
function lignesDeBase(): LigneJour[] {
  return [
    ...jours("2026-12-05", REF).map((j) => ligne("1111111111", j, 100, 5)), // CPL 20 : dans la cible
    ...jours("2026-12-05", REF).map((j) => ligne("2222222222", j, 80, j <= "2026-12-06" ? 1 : 0)), // 560 dépensés, 2 leads : à surveiller
    ...jours("2026-12-10", REF).map((j) => ligne("3333333333", j, 20, 1)), // récente : 2 leads, CPL 20, indicatif
  ];
}
const rapport = (surcharge: Partial<Parameters<typeof construireRapport>[0]> = {}) => construireRapport({ jour: REF, lignes: lignesDeBase(), annonces: ANNONCES, reglages: REGLAGES, deviseCompte: "MAD", leadsCrm7: 39, ...surcharge });

test("rapport : hier, veille, 7 jours, mois, calculés sur des totaux", () => {
  const r = rapport();
  assert.deepEqual([r.hier.depenses, r.hier.leads, r.hier.cpl], [200, 6, 33.33]);
  assert.deepEqual([r.veille.depenses, r.veille.leads], [200, 6]);
  assert.deepEqual([r.sept.du, r.sept.au, r.sept.depenses, r.sept.leads, r.sept.cpl], ["2026-12-05", REF, 1300, 39, 33.33]);
  assert.deepEqual([r.septPrecedents.depenses, r.septPrecedents.leads, r.septPrecedents.cpl], [0, 0, null]); // pas de donnée avant : pas de CPL inventé
  assert.deepEqual([r.mois.du, r.mois.depenses, r.mois.leads, r.mois.budget, r.mois.partBudget], ["2026-12-01", 1300, 39, 4000, 0.325]);
  assert.equal(r.devise, "MAD");
  assert.equal(r.comparable, true);
  assert.equal(r.joursAvecDonnees, 7);
});

test("rapport : meilleures créatives (fiables d'abord, puis indicatives), publicités à surveiller à part", () => {
  const r = rapport();
  assert.deepEqual(r.meilleures.map((a) => [a.nom, a.ind.cpl, a.provisoire, a.avis]), [["Audit gratuit V1", 20, false, "CONTINUE"], ["Avant/Après V1", 20, true, "INSUFFICIENT_DATA"]]);
  assert.deepEqual(r.aSurveiller.map((a) => [a.nom, a.ind.depenses, a.ind.leads, a.avis]), [["Rentabilité V2", 560, 2, "PAUSE"]]);
  assert.ok(!r.meilleures.some((a) => a.avis === "PAUSE"), "une publicité à mettre en pause ne figure pas parmi les meilleures");
  assert.equal(r.meilleures[0].miniature, "https://exemple.test/a.jpg");
});

test("classement complet : les bonnes d'abord (fiables puis indicatives), puis les autres de la plus dépensière à la moins dépensière", () => {
  const lignes = [...lignesDeBase(), ...jours("2026-12-05", REF).map((j) => ligne("4444444444", j, 30, 0))]; // dépense sans lead
  const c = classerAnnonces(lignes, { ...ANNONCES, "4444444444": { nom: "Sans lead", campagne: "X", ensemble: "", statut: "PAUSED", miniature: "" } }, REGLAGES, true);
  assert.deepEqual(c.map((a) => a.nom), ["Audit gratuit V1", "Avant/Après V1", "Rentabilité V2", "Sans lead"]);
  const sansComparaison = classerAnnonces(lignes, ANNONCES, REGLAGES, false);
  assert.ok(sansComparaison.every((a) => a.avis === null));
  assert.equal(sansComparaison[0].nom, "Audit gratuit V1");
});

test("série par jour : du plus récent au plus ancien, jours sans donnée signalés", () => {
  const s = serieJournaliere(lignesDeBase().filter((l) => l.jour !== "2026-12-09"), "2026-12-08", REF);
  assert.deepEqual(s.map((x) => [x.jour, x.donnee]), [["2026-12-11", true], ["2026-12-10", true], ["2026-12-09", false], ["2026-12-08", true]]);
  assert.deepEqual([s[0].ind.depenses, s[0].ind.leads, s[0].ind.cpl], [200, 6, 33.33]);
  assert.deepEqual([s[2].ind.depenses, s[2].ind.cpl], [0, null]);
});

test("rapport : campagnes sur 7 jours, de la plus dépensière à la moins dépensière", () => {
  assert.deepEqual(rapport().campagnes.map((c) => [c.nom, c.ind.depenses, c.ind.leads]), [["Audit gratuit", 1260, 37], ["Rentabilité", 40, 2]]);
});

test("rapport : alertes (CPL d'hier, publicité sans résultat, écart avec le CRM)", () => {
  const textes = rapport({ leadsCrm7: 20 }).alertes.map((a) => `${a.niveau}|${a.texte}`).join("\n");
  assert.match(textes, /attention\|CPL d'hier de 33,33 MAD, au-dessus du CPL cible de 22,00 MAD\./);
  assert.match(textes, /attention\|1 publicité dépense sans résultat suffisant sur 7 jours : « Rentabilité V2 » \(560,00 MAD, 2 leads\)\./);
  assert.match(textes, /danger\|Meta annonce 39 leads sur 7 jours mais le CRM n'en a reçu que 20/);
  assert.equal(rapport({ leadsCrm7: 39 }).alertes.some((a) => /CRM/.test(a.texte)), false);
  assert.equal(rapport({ leadsCrm7: null }).ecartCrm, null);
});

test("rapport : aucun lead hier, aucune donnée, budget du mois", () => {
  const sansLeadHier = lignesDeBase().map((l) => (l.jour === REF ? { ...l, leads: 0 } : l));
  assert.match(rapport({ lignes: sansLeadHier }).alertes.map((a) => a.texte).join("\n"), /Aucun lead hier pour 200,00 MAD dépensés\./);
  assert.match(rapport({ lignes: lignesDeBase().filter((l) => l.jour !== REF) }).alertes.map((a) => a.texte).join("\n"), /Meta n'a envoyé aucune donnée pour ce jour/);
  const gros = [...lignesDeBase(), ...jours("2026-12-01", "2026-12-04").map((j) => ligne("1111111111", j, 300, 10))]; // 1300 + 1200 = 2500 / 4000 = 62 % à 35 % du mois
  assert.match(rapport({ lignes: gros }).alertes.map((a) => a.texte).join("\n"), /63 % du budget du mois déjà dépensé alors que 35 % du mois est écoulé\./);
  const depasse = [...lignesDeBase(), ...jours("2026-12-01", "2026-12-04").map((j) => ligne("1111111111", j, 700, 10))];
  assert.ok(rapport({ lignes: depasse }).alertes.some((a) => a.niveau === "danger" && /Budget du mois dépassé/.test(a.texte)));
  assert.equal(rapport({ lignes: lignesDeBase().filter((l) => l.metaAdId === "1111111111") }).alertes.some((a) => /dépense/.test(a.texte) && /sans résultat/.test(a.texte)), false);
});

test("rapport : devise différente des réglages → aucune comparaison au CPL cible", () => {
  const r = rapport({ deviseCompte: "EUR" });
  assert.equal(r.comparable, false);
  assert.ok(r.meilleures.every((a) => a.avis === null));
  assert.equal(r.aSurveiller.length, 0);
  const textes = r.alertes.map((a) => a.texte).join("\n");
  assert.match(textes, /devise du compte Meta \(EUR\) diffère/);
  assert.doesNotMatch(textes, /au-dessus du CPL cible/);
});

test("évolution : pourcentage, absent si la base est nulle", () => {
  assert.equal(evolution(12, 10), 20);
  assert.equal(evolution(8, 10), -20);
  assert.equal(evolution(5, 0), null);
  assert.equal(evolution(null, 10), null);
  assert.equal(evolution(5, null), null);
});

/* ------------------------------ Commentaire de Claude ------------------------------ */

test("commentaire : réponse lue même entourée de texte, listes bornées, réponse inexploitable refusée", () => {
  const ok = lireAnalyse('Voici :\n```json\n{"resume": "  Bonne journée : 6 leads.  ", "points_forts": ["a", "b", "c", "d", ""], "a_surveiller": "pas une liste", "actions": ["Tester une nouvelle image"]}\n```');
  assert.ok(ok.ok);
  if (ok.ok) assert.deepEqual(ok.analyse, { resume: "Bonne journée : 6 leads.", pointsForts: ["a", "b", "c"], aSurveiller: [], actions: ["Tester une nouvelle image"] });
  assert.equal(lireAnalyse("Pas de JSON ici").ok, false);
  assert.equal(lireAnalyse('{"points_forts": ["x"]}').ok, false);
  assert.equal(lireAnalyse('{"resume": "   "}').ok, false);
  const long = lireAnalyse(JSON.stringify({ resume: "x".repeat(2000), points_forts: ["y".repeat(900)] }));
  assert.ok(long.ok && long.analyse.resume.length === 700 && long.analyse.pointsForts[0].length === 260);
});

test("commentaire : l'IA ne reçoit que les chiffres calculés (ni adresse d'image, ni identifiant)", () => {
  const p = promptAnalyse(rapport());
  assert.match(p, /"depenses": 200/);
  assert.match(p, /Audit gratuit V1/);
  assert.doesNotMatch(p, /https?:\/\//);
  assert.doesNotMatch(p, /1111111111/);
  assert.match(promptAnalyse(rapport({ deviseCompte: "EUR" })), /non comparable/);
});

/* ------------------------------ Erreurs et adresses Meta ------------------------------ */

test("erreurs Meta : explication en français avec le détail technique, jamais de jeton", () => {
  const e = (code: number | null, status = 400, message = "Détail Meta") => expliquerErreurMeta({ status, code, sousCode: null, message });
  assert.match(e(190), /jeton.*expiré.*META_ADS_ACCESS_TOKEN.*code 190/);
  assert.match(e(200), /ads_read/);
  assert.match(e(10), /ads_read/);
  assert.match(e(100), /META_AD_ACCOUNT_ID/);
  assert.match(e(17), /limite temporairement/);
  assert.match(e(2, 500), /momentanément indisponible/);
  assert.match(e(null, 503), /momentanément indisponible/);
  assert.match(e(null, 0, "timeout"), /Connexion à Meta impossible/);
  assert.match(e(999), /Meta a répondu par une erreur\. \(code 999, HTTP 400 : « Détail Meta »\)/);
  assert.ok(e(190, 400, "x ".repeat(300)).length < 600);
});

test("pages suivantes : seulement chez Meta, en https", () => {
  assert.equal(urlSuivanteAutorisee("https://graph.facebook.com/v26.0/act_1/insights?after=abc"), true);
  for (const mauvaise of ["http://graph.facebook.com/v26.0/act_1/insights", "https://graph.facebook.com.evil.test/v26.0/x", "https://evil.test/v26.0/x", "https://graph.facebook.com:8443/v26.0/x", "https://user:pw@graph.facebook.com/v26.0/x", "https://graph.facebook.com/autre", "pas une adresse"]) {
    assert.equal(urlSuivanteAutorisee(mauvaise), false, mauvaise);
  }
});

test("compte publicitaire : avec ou sans « act_ », uniquement des chiffres", () => {
  assert.equal(normaliserCompte("1234567890"), "act_1234567890");
  assert.equal(normaliserCompte(" act_1234567890 "), "act_1234567890");
  assert.equal(normaliserCompte("ACT_1234567890"), "act_1234567890");
  for (const x of ["", undefined, "abc", "act_", "12", "1234567890; drop", "act_12 34"]) assert.equal(normaliserCompte(x), null, String(x));
});

test("âge d'une mise à jour : lisible d'un coup d'œil", () => {
  const maintenant = new Date("2026-12-12T10:00:00Z");
  const il = (minutes: number) => ilYa(new Date(maintenant.getTime() - minutes * 60_000), maintenant);
  assert.equal(il(0), "à l'instant");
  assert.equal(il(25), "il y a 25 min");
  assert.equal(il(60), "il y a 1 h");
  assert.equal(il(60 * 47), "il y a 47 h");
  assert.equal(il(60 * 72), "il y a 3 j");
  assert.equal(ilYa(new Date("2026-12-12T11:00:00Z"), maintenant), "à l'instant", "une horloge en avance ne donne pas de durée négative");
});
