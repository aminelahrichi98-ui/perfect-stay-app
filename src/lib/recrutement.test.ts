import assert from "node:assert/strict";
import { test } from "node:test";
import { basculerEtape, CHECKLISTS, codePourPoste, compter, compterParPoste, comparerCandidats, etapesDuPoste, filtrer, formaterTelephone, grouperParPole, libellePoste, lienWhatsapp, lireCandidat, lirePoste, nomDejaPris, normaliserTelephone, progression, racineNom, STATUTS, trier, validerPoste, validerSaisie, type Candidat, type Poste } from "./recrutement.ts";

const cand = (id: string, plus: Partial<Candidat> = {}): Candidat => ({ id, nom: id, telephone: "0612345678", poste: "setter", note_vocale: 0, experience: false, poste_actuel: "", experience_poste: "", statut: "nouveau", notes: "", onboarding: [], date_ajout: "2026-12-01T10:00:00Z", ...plus });

test("numéros marocains : toutes les écritures courantes donnent 06XXXXXXXX", () => {
  for (const brut of ["0612345678", "06 12 34 56 78", "06.12.34.56.78", "06-12-34-56-78", "+212612345678", "+212 6 12 34 56 78", "+212 (0)6 12 34 56 78", "00212612345678", "212612345678", "612345678", "  0612345678  "]) {
    assert.equal(normaliserTelephone(brut), "0612345678", brut);
  }
  assert.equal(normaliserTelephone("0712345678"), "0712345678");
  assert.equal(normaliserTelephone("0522123456"), "0522123456"); // fixe
  assert.equal(normaliserTelephone("+212712345678"), "0712345678");
});

test("numéros invalides refusés", () => {
  for (const brut of ["", "abc", "061234567", "06123456789", "0812345678", "0012345678", "+33612345678", "+2128123456789", "123"]) {
    assert.equal(normaliserTelephone(brut), null, brut);
  }
});

test("lien WhatsApp : indicatif 212 sans + ni espaces", () => {
  assert.equal(lienWhatsapp("0612345678"), "https://wa.me/212612345678");
  assert.equal(lienWhatsapp("06 12 34 56 78"), "https://wa.me/212612345678");
  assert.equal(lienWhatsapp("+212 6 12 34 56 78"), "https://wa.me/212612345678");
  assert.equal(lienWhatsapp("n'importe quoi"), "");
  assert.equal(formaterTelephone("0612345678"), "06 12 34 56 78");
});

test("tri : expérience d'abord, puis note décroissante, puis date (plus ancien d'abord)", () => {
  const liste = [
    cand("sans-exp-5", { note_vocale: 5 }),
    cand("exp-3-recent", { experience: true, note_vocale: 3, date_ajout: "2026-12-05T10:00:00Z" }),
    cand("exp-5", { experience: true, note_vocale: 5 }),
    cand("exp-3-ancien", { experience: true, note_vocale: 3, date_ajout: "2026-12-02T10:00:00Z" }),
    cand("sans-exp-2", { note_vocale: 2 }),
  ];
  assert.deepEqual(trier(liste).map((c) => c.id), ["exp-5", "exp-3-ancien", "exp-3-recent", "sans-exp-5", "sans-exp-2"]);
});

test("Recruté puis Refusé relégués en bas, même avec une excellente note", () => {
  const liste = [
    cand("refuse-top", { statut: "refuse", experience: true, note_vocale: 5 }),
    cand("recrute-top", { statut: "recrute", experience: true, note_vocale: 5 }),
    cand("nouveau-faible", { note_vocale: 1 }),
    cand("rappeler", { statut: "a_rappeler", experience: true, note_vocale: 4 }),
  ];
  assert.deepEqual(trier(liste).map((c) => c.id), ["rappeler", "nouveau-faible", "recrute-top", "refuse-top"]);
});

test("« À rappeler » : les meilleurs profils d'abord, sans manipulation", () => {
  const liste = [cand("a", { statut: "a_rappeler", note_vocale: 2 }), cand("b", { statut: "a_rappeler", experience: true, note_vocale: 3 }), cand("c", { statut: "a_rappeler", experience: true, note_vocale: 5 }), cand("d", { statut: "nouveau", experience: true, note_vocale: 5 })];
  assert.deepEqual(filtrer(liste, { statut: "a_rappeler", poste: "tous" }).map((c) => c.id), ["c", "b", "a"]);
});

test("filtres et compteurs : le compteur suit le poste choisi", () => {
  const liste = [cand("1"), cand("2", { statut: "a_rappeler" }), cand("3", { poste: "menage", statut: "a_rappeler" }), cand("4", { poste: "menage", statut: "refuse" }), cand("5", { statut: "recrute" })];
  assert.deepEqual(compter(liste, "tous"), { tous: 5, nouveau: 1, a_rappeler: 2, entretien: 0, refuse: 1, recrute: 1 });
  assert.deepEqual(compter(liste, "setter"), { tous: 3, nouveau: 1, a_rappeler: 1, entretien: 0, refuse: 0, recrute: 1 });
  assert.deepEqual(filtrer(liste, { statut: "tous", poste: "menage" }).map((c) => c.id), ["3", "4"]);
  assert.equal(filtrer(liste, { statut: "entretien", poste: "tous" }).length, 0);
});

test("compteurs par poste : total et statuts, un poste sans candidat est absent", () => {
  const r = compterParPoste([
    { poste: "setter", statut: "nouveau" },
    { poste: "setter", statut: "a_rappeler" },
    { poste: "setter", statut: "a_rappeler" },
    { poste: "menage", statut: "recrute" },
    { poste: "menage", statut: "bizarre" },
  ]);
  assert.deepEqual(r.setter, { tous: 3, nouveau: 1, a_rappeler: 2, entretien: 0, refuse: 0, recrute: 0 });
  assert.deepEqual(r.menage, { tous: 2, nouveau: 0, a_rappeler: 0, entretien: 0, refuse: 0, recrute: 1 });
  assert.equal(r.check_in, undefined);
});

test("onboarding : modèle Setter à 10 étapes, progression X/Y, bascule sûre", () => {
  assert.equal(etapesDuPoste("setter").length, 10);
  assert.equal(new Set(etapesDuPoste("setter").map((e) => e.id)).size, 10, "identifiants uniques");
  assert.equal(etapesDuPoste("setter")[7].libelle, "3 appels en écoute/shadow avec Amine réalisés");
  assert.deepEqual(etapesDuPoste("menage"), []);
  assert.deepEqual(etapesDuPoste("inconnu"), []);
  assert.deepEqual(progression({ poste: "setter", onboarding: ["convention", "acces_crm"] }), { fait: 2, total: 10 });
  // Une étape retirée du modèle ne compte plus ; un poste sans modèle donne 0/0
  assert.deepEqual(progression({ poste: "setter", onboarding: ["convention", "etape_supprimee"] }), { fait: 1, total: 10 });
  assert.deepEqual(progression({ poste: "menage", onboarding: ["x"] }), { fait: 0, total: 0 });
  assert.deepEqual(basculerEtape([], "setter", "convention", true), ["convention"]);
  assert.deepEqual(basculerEtape(["convention", "acces_crm"], "setter", "convention", false), ["acces_crm"]);
  assert.deepEqual(basculerEtape(["convention"], "setter", "convention", true), ["convention"], "pas de doublon");
  assert.equal(basculerEtape([], "setter", "inexistante", true), null);
  assert.equal(basculerEtape([], "menage", "convention", true), null);
});

test("listes : statuts et modèles de check-list cohérents", () => {
  assert.deepEqual(STATUTS.map((s) => s.label), ["Nouveau", "À rappeler", "Entretien", "Refusé", "Recruté"]);
  assert.deepEqual(Object.keys(CHECKLISTS).sort(), ["check_in", "menage", "setter"]); // les trois postes de base de la migration 0019
});

test("postes : identifiant stable tiré du nom, sans accents, jamais en double", () => {
  assert.equal(racineNom("  Responsable Ménage  "), "responsable_menage");
  assert.equal(racineNom("Check-in / Accueil"), "check_in_accueil");
  assert.equal(racineNom("Chargé(e) d'événements"), "charge_e_d_evenements");
  assert.equal(racineNom("مسؤول"), "");
  assert.equal(codePourPoste("Community manager", ["setter"]), "community_manager");
  assert.equal(codePourPoste("Setter", ["setter"]), "setter_2");
  assert.equal(codePourPoste("Setter", ["setter", "setter_2"]), "setter_3");
  assert.equal(codePourPoste("مسؤول", []), "poste");
  assert.equal(codePourPoste("مسؤول", ["poste"]), "poste_2");
  assert.equal(codePourPoste("Tous", []), "tous_2", "« tous » est réservé (adresse de la liste complète)");
  assert.match(codePourPoste("x".repeat(200), []), /^[a-z0-9_]{1,60}$/);
});

test("postes : doublons de nom repérés sans tenir compte des accents ni des majuscules", () => {
  const postes: Poste[] = [{ code: "menage", nom: "Ménage", pole: "Opérations" }, { code: "setter", nom: "Setter", pole: "Sales / CRM" }];
  assert.equal(nomDejaPris("menage", postes), true);
  assert.equal(nomDejaPris("  MÉNAGE ", postes), true);
  assert.equal(nomDejaPris("Ménage", postes, "menage"), false, "un poste ne s'oppose pas à lui-même");
  assert.equal(nomDejaPris("Closer", postes), false);
  assert.equal(nomDejaPris("مسؤول", postes), false);
});

test("postes : saisie contrôlée (nom, pôle) et lecture sûre", () => {
  const poles = ["Sales / CRM", "Opérations"];
  assert.deepEqual(validerPoste({ nom: "  Agent   de  ménage ", pole: "Opérations" }, poles), { ok: true, valeur: { nom: "Agent de ménage", pole: "Opérations" } });
  assert.match((validerPoste({ nom: " ", pole: "Opérations" }, poles) as { erreur: string }).erreur, /nom du poste/);
  assert.match((validerPoste({ nom: "x".repeat(101), pole: "Opérations" }, poles) as { erreur: string }).erreur, /trop long/);
  assert.match((validerPoste({ nom: "Closer", pole: "Pirates" }, poles) as { erreur: string }).erreur, /pôle/);
  assert.deepEqual(lirePoste({ code: "setter", nom: null, pole: "Sales / CRM", autre: 1 }), { code: "setter", nom: "", pole: "Sales / CRM" });
  assert.equal(libellePoste([{ code: "setter", nom: "Setter", pole: "x" }], "setter"), "Setter");
  assert.equal(libellePoste([], "ancien_poste"), "ancien_poste", "poste disparu : on montre l'identifiant");
});

test("postes : regroupés par pôle, dans l'ordre des pôles, pôles vides absents", () => {
  const poles = ["Sales / CRM", "Marketing", "Opérations"];
  const postes = [
    { nom: "Ménage", pole: "Opérations" },
    { nom: "Setter", pole: "Sales / CRM" },
    { nom: "Check-in", pole: "Opérations" },
    { nom: "Ancien", pole: "Pôle disparu" },
  ];
  const g = grouperParPole(postes, poles);
  assert.deepEqual(g.map((x) => x.pole), ["Sales / CRM", "Opérations", "Pôle disparu"]);
  assert.deepEqual(g[1].postes.map((p) => p.nom), ["Check-in", "Ménage"]);
  assert.deepEqual(grouperParPole([], poles), []);
});

test("saisie : valeurs propres, erreurs en français", () => {
  const ok = validerSaisie({ nom: "  Samira B.  ", telephone: "+212 6 12 34 56 78", poste: "setter", note_vocale: 4, experience: true, poste_actuel: " Télévendeuse ", experience_poste: " 2 ans chez Marjane ", notes: " dispo lundi " });
  assert.deepEqual(ok, { ok: true, valeur: { nom: "Samira B.", telephone: "0612345678", poste: "setter", note_vocale: 4, experience: true, poste_actuel: "Télévendeuse", experience_poste: "2 ans chez Marjane", notes: "dispo lundi" } });
  const base = { nom: "A", telephone: "0612345678", poste: "setter", note_vocale: 0, experience: false, poste_actuel: "", experience_poste: "", notes: "" };
  assert.match((validerSaisie({ ...base, nom: " " }) as { erreur: string }).erreur, /nom/);
  assert.match((validerSaisie({ ...base, telephone: "123" }) as { erreur: string }).erreur, /Numéro marocain invalide/);
  assert.match((validerSaisie({ ...base, poste: "Poste inconnu !" }) as { erreur: string }).erreur, /poste/);
  assert.match((validerSaisie({ ...base, poste: "" }) as { erreur: string }).erreur, /poste/);
  assert.equal(validerSaisie({ ...base, poste: "responsable_menage" }).ok, true, "un poste créé dans l'écran est accepté (son existence est vérifiée côté serveur)");
  assert.match((validerSaisie({ ...base, note_vocale: 6 }) as { erreur: string }).erreur, /0 à 5/);
  assert.match((validerSaisie({ ...base, note_vocale: 2.5 }) as { erreur: string }).erreur, /0 à 5/);
  assert.match((validerSaisie({ ...base, statut: "licencié" }) as { erreur: string }).erreur, /Statut/);
  assert.equal(validerSaisie({ ...base, statut: "entretien" }).ok, true);
  // Champs facultatifs : absents = vides, et bornés en longueur
  const sans = validerSaisie({ nom: "A", telephone: "0612345678", poste: "setter", note_vocale: 0, experience: false, notes: "" } as never);
  assert.deepEqual(sans.ok && [sans.valeur.poste_actuel, sans.valeur.experience_poste], ["", ""]);
  const long = validerSaisie({ ...base, poste_actuel: "x".repeat(500), experience_poste: "y".repeat(3000) });
  assert.deepEqual(long.ok && [long.valeur.poste_actuel.length, long.valeur.experience_poste.length], [200, 1000]);
});

test("lecture d'une ligne de la base : valeurs de secours sûres", () => {
  const c = lireCandidat({ id: "x", nom: "N", telephone: "0612345678", poste: "setter", note_vocale: 9, experience: 1, poste_actuel: null, statut: "bizarre", notes: null, onboarding: ["a", 3, null, "b"], date_ajout: "2026-12-01T10:00:00Z" });
  assert.deepEqual([c.note_vocale, c.experience, c.statut, c.notes, c.onboarding, c.poste_actuel, c.experience_poste], [5, true, "nouveau", "", ["a", "b"], "", ""]);
  assert.deepEqual(lireCandidat({ id: "y", onboarding: "pas un tableau" }).onboarding, []);
  assert.ok(comparerCandidats(cand("a"), cand("b")) < 0);
});
