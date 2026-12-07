import assert from "node:assert/strict";
import { test } from "node:test";
import { basculerEtape, CHECKLISTS, compter, comparerCandidats, etapesDuPoste, filtrer, formaterTelephone, lienWhatsapp, lireCandidat, normaliserTelephone, POSTES, progression, STATUTS, trier, validerSaisie, type Candidat } from "./recrutement.ts";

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

test("listes : postes, statuts et modèles cohérents", () => {
  assert.deepEqual(POSTES.map((p) => p.label), ["Setter", "Ménage", "Check-in"]);
  assert.deepEqual(STATUTS.map((s) => s.label), ["Nouveau", "À rappeler", "Entretien", "Refusé", "Recruté"]);
  for (const p of POSTES) assert.ok(p.value in CHECKLISTS, `modèle de check-list prévu pour ${p.value}`);
});

test("saisie : valeurs propres, erreurs en français", () => {
  const ok = validerSaisie({ nom: "  Samira B.  ", telephone: "+212 6 12 34 56 78", poste: "setter", note_vocale: 4, experience: true, poste_actuel: " Télévendeuse ", experience_poste: " 2 ans chez Marjane ", notes: " dispo lundi " });
  assert.deepEqual(ok, { ok: true, valeur: { nom: "Samira B.", telephone: "0612345678", poste: "setter", note_vocale: 4, experience: true, poste_actuel: "Télévendeuse", experience_poste: "2 ans chez Marjane", notes: "dispo lundi" } });
  const base = { nom: "A", telephone: "0612345678", poste: "setter", note_vocale: 0, experience: false, poste_actuel: "", experience_poste: "", notes: "" };
  assert.match((validerSaisie({ ...base, nom: " " }) as { erreur: string }).erreur, /nom/);
  assert.match((validerSaisie({ ...base, telephone: "123" }) as { erreur: string }).erreur, /Numéro marocain invalide/);
  assert.match((validerSaisie({ ...base, poste: "pirate" }) as { erreur: string }).erreur, /poste/);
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
