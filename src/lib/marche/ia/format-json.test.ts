import assert from "node:assert/strict";
import { test } from "node:test";
import { SchemaExtractionIA, extractionVide } from "../extraction.ts";
import { completer, extraireJson, guideFormat, lireReponse } from "./format-json.ts";

const lu = (texte: string, confiance = "haute") => ({ texte, libelle: "", capture: 1, confiance });

test("le modèle vide respecte le schéma complet", () => {
  assert.equal(SchemaExtractionIA.safeParse(extractionVide()).success, true);
});

test("extraction du JSON : blocs de code, phrases autour, accolades dans les textes", () => {
  assert.deepEqual(extraireJson('{"a":1}'), { a: 1 });
  assert.deepEqual(extraireJson('Voici :\n```json\n{"a":{"b":[1,2]}}\n```\nFin.'), { a: { b: [1, 2] } });
  assert.deepEqual(extraireJson('Intro {"texte":"une } accolade \\" et { une autre"} fin'), { texte: 'une } accolade " et { une autre' });
  assert.deepEqual(extraireJson('{"a":1} puis {"b":2}'), { a: 1 });
  assert.equal(extraireJson("aucun objet ici"), undefined);
  assert.equal(extraireJson('{"a":1, "b": '), undefined); // réponse coupée
  assert.equal(extraireJson('{"a":1,}'), undefined); // virgule en trop
});

test("champs oubliés complétés par des valeurs vides, jamais inventés", () => {
  const r = lireReponse(JSON.stringify({ metriques: { revenu_annuel_bas: lu("139 076 MAD") }, devise: lu("MAD") }));
  assert.equal(r.ok, true);
  if (r.ok) {
    assert.equal(r.extraction.metriques.revenu_annuel_bas.texte, "139 076 MAD");
    assert.equal(r.extraction.metriques.revenu_annuel_haut.texte, "");
    assert.equal(r.extraction.metriques.revenu_annuel_haut.confiance, "absente");
    assert.equal(r.extraction.localisation.ville.texte, "");
    assert.deepEqual(r.extraction.comparables, []);
  }
});

test("tolérance : valeur nue, nombre à la place d'un texte, null, texte à la place d'un entier", () => {
  const c = completer(extractionVide(), {
    localisation: { ville: "Casablanca", quartier: null },
    metriques: { prix_moyen_nuit: 620, taux_occupation: { texte: 68, capture: "2", confiance: "haute" } },
    plusieurs_segments: "oui", // type incorrect : valeur par défaut conservée
  });
  assert.deepEqual([c.localisation.ville.texte, c.localisation.ville.confiance, c.localisation.quartier.texte], ["Casablanca", "moyenne", ""]);
  assert.deepEqual([c.metriques.prix_moyen_nuit.texte, c.metriques.taux_occupation.texte, c.metriques.taux_occupation.capture], ["620", "68", 2]);
  assert.equal(c.plusieurs_segments, false);
});

test("réponse invalide : erreurs lisibles pour la demande de correction", () => {
  const r = lireReponse(JSON.stringify({ devise: lu("MAD", "certaine"), percentiles: [{ libelle: "25th", rang: null }] }));
  assert.equal(r.ok, false);
  if (!r.ok) {
    assert.match(r.erreurs, /devise\.confiance/);
    assert.match(r.erreurs, /percentiles\.0/);
  }
  const vide = lireReponse("Je ne peux pas lire ce document.");
  assert.equal(vide.ok, false);
});

test("guide du format : modèle, forme des éléments de liste, valeurs permises", () => {
  const g = guideFormat();
  assert.equal(SchemaExtractionIA.safeParse(JSON.parse(g.modele)).success, true);
  const el = JSON.parse(g.elements);
  assert.deepEqual(Object.keys(el).sort(), ["autres_metriques", "comparables", "parametres_recherche", "percentiles", "revenus_mensuels"].sort());
  assert.ok("revenu_annuel" in el.comparables && "metrique" in el.percentiles && "lisible" in el.revenus_mensuels);
  assert.ok(g.explications.some((e) => e.startsWith("base_revenus.frais_plateforme_inclus")));
  assert.ok(g.valeurs.some((v) => /nature_valeur_centrale : .*« mediane »/.test(v)));
  assert.ok(g.valeurs.some((v) => /« oui », « non », « inconnu »/.test(v)));
});
