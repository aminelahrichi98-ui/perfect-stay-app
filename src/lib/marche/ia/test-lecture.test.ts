import assert from "node:assert/strict";
import { test } from "node:test";
import { PDFDocument } from "pdf-lib";
import type { ExtractionIA } from "../extraction.ts";
import type { FournisseurExtraction, ResultatIA } from "./fournisseur.ts";
import { LIGNES_PDF_TEST, pdfDeTest, testerLecture } from "./test-lecture.ts";

const lu = (texte: string, confiance: "haute" | "absente" = "haute") => ({ texte, libelle: "", capture: texte ? 1 : 0, confiance });
const vide = () => lu("", "absente");
function extraction(plus: Partial<{ bas: string; haut: string; central: string; devise: string }> = {}): ExtractionIA {
  return {
    source: "PriceLabs",
    localisation: { pays: lu("Morocco"), ville: lu("Casablanca"), quartier: lu("Test") },
    logement: { type: lu("Apartment"), chambres: lu("1"), capacite: vide(), standing: vide() },
    periode: { debut: lu("01/11/2025"), fin: lu("31/10/2026"), type: lu("last 12 months") },
    devise: lu(plus.devise ?? "MAD"),
    base_revenus: { frais_plateforme_inclus: "inconnu", frais_menage_inclus: "inconnu", taxes_incluses: "inconnu", definition: vide() },
    metriques: { revenu_annuel_bas: lu(plus.bas ?? "139 076 MAD"), revenu_annuel_central: plus.central ? lu(plus.central) : vide(), revenu_annuel_haut: lu(plus.haut ?? "174 509 MAD"), revenu_mensuel_moyen: vide(), prix_moyen_nuit: lu("620 MAD"), taux_occupation: lu("68 %"), nuits_reservees: vide(), nombre_logements: vide() },
    nature_valeur_centrale: "inconnu",
    percentiles: [], revenus_mensuels: [], comparables: [], parametres_recherche: [], infos_frais: "", autres_metriques: [], plusieurs_segments: false, segments_detectes: [], avertissements: [], champs_manquants: [],
  };
}
const fournisseur = (r: ResultatIA, recu: { octets?: Buffer } = {}): FournisseurExtraction => ({
  nom: "faux", modele: "faux-modele",
  async extraire(captures) { recu.octets = captures[0].donnees; return r; },
});

test("le PDF de test est un vrai PDF d'une page, avec les valeurs attendues", async () => {
  const pdf = await pdfDeTest();
  assert.equal(pdf.subarray(0, 5).toString("latin1"), "%PDF-");
  assert.equal((await PDFDocument.load(pdf)).getPageCount(), 1);
  assert.ok(LIGNES_PDF_TEST.some((l) => l.includes("139 076")) && LIGNES_PDF_TEST.some((l) => l.includes("174 509")));
});

test("lecture fidèle : test réussi", async () => {
  const recu: { octets?: Buffer } = {};
  const r = await testerLecture(fournisseur({ ok: true, extraction: extraction(), modele: "claude-opus-5-5", repli: false }, recu));
  assert.equal(r.ok, true);
  assert.equal(recu.octets?.subarray(0, 5).toString("latin1"), "%PDF-");
  if (r.ok) assert.deepEqual(r.lu, { bas: 139076, haut: 174509, occupation: 68, adr: 620, devise: "MAD" });
});

test("lecture infidèle ou inventée : test échoué avec le détail des écarts", async () => {
  const faux = await testerLecture(fournisseur({ ok: true, extraction: extraction({ bas: "193 076 MAD", central: "150 000 MAD" }), modele: "m", repli: false }));
  assert.equal(faux.ok, false);
  if (!faux.ok) {
    assert.equal(faux.etape, "controle");
    assert.ok(faux.ecarts?.some((e) => /Revenu annuel bas : lu 193076, attendu 139076/.test(e)));
    assert.ok(faux.ecarts?.some((e) => /Valeur centrale inventée/.test(e)));
  }
  const illisible = await testerLecture(fournisseur({ ok: true, extraction: extraction({ haut: "~175 000" }), modele: "m", repli: false }));
  assert.equal(illisible.ok, false);
});

test("erreur du service : renvoyée avec son détail", async () => {
  const r = await testerLecture(fournisseur({ ok: false, code: "cle_invalide", erreur: "La clé du service d'IA est refusée.", detail: "401 invalid x-api-key" }));
  assert.deepEqual(r.ok === false && [r.etape, r.erreur, r.detail], ["appel", "La clé du service d'IA est refusée.", "401 invalid x-api-key"]);
});
