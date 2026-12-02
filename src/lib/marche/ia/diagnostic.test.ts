import assert from "node:assert/strict";
import { test } from "node:test";
import { diagnostiquer, fournisseurChoisi, nettoyerCle, raisonIndisponible } from "./diagnostic.ts";

test("fournisseur : absent ou vide = claude (la valeur vide ne doit pas tout bloquer)", () => {
  assert.deepEqual(fournisseurChoisi({}), { valeur: "claude", defaut: true });
  assert.deepEqual(fournisseurChoisi({ ESTIMATEUR_IA_FOURNISSEUR: "" }), { valeur: "claude", defaut: true });
  assert.deepEqual(fournisseurChoisi({ ESTIMATEUR_IA_FOURNISSEUR: "  " }), { valeur: "claude", defaut: true });
  assert.deepEqual(fournisseurChoisi({ ESTIMATEUR_IA_FOURNISSEUR: " Claude " }), { valeur: "claude", defaut: false });
});

test("clé : guillemets et espaces retirés, jamais de valeur dans le diagnostic", () => {
  assert.equal(nettoyerCle('  "sk-ant-abc123"  '), "sk-ant-abc123");
  assert.equal(nettoyerCle("'sk-ant-abc123'"), "sk-ant-abc123");
  assert.equal(nettoyerCle(undefined), "");
  const d = diagnostiquer({ ANTHROPIC_API_KEY: '"sk-ant-api03-SECRET-SECRET"' });
  assert.deepEqual(d.cle, { etat: "presente", longueur: 26, formatReconnu: true, guillemets: true });
  assert.ok(!JSON.stringify(d).includes("SECRET"), "la clé ne doit jamais apparaître");
});

test("trois situations distinctes : absente, vide, présente", () => {
  assert.equal(diagnostiquer({}).cle.etat, "absente");
  assert.equal(diagnostiquer({ ANTHROPIC_API_KEY: "" }).cle.etat, "vide");
  assert.equal(diagnostiquer({ ANTHROPIC_API_KEY: "   " }).cle.etat, "vide");
  assert.equal(diagnostiquer({ ANTHROPIC_API_KEY: "sk-ant-x" }).cle.etat, "presente");
  assert.equal(diagnostiquer({ ANTHROPIC_API_KEY: "autre-chose" }).cle.formatReconnu, false);
});

test("variable au nom proche repérée (faute de frappe), sans l'URL de base du service", () => {
  const d = diagnostiquer({ ANTROPIC_API_KEY: "sk-ant-x", CLAUDE_KEY: "x", ANTHROPIC_BASE_URL: "http://x", NEXT_PUBLIC_SUPABASE_URL: "x" });
  assert.deepEqual(d.variablesProches, ["ANTROPIC_API_KEY", "CLAUDE_KEY"]);
  // Les variables de l'application et d'autres services ne sont pas confondues avec la clé
  const autres = diagnostiquer({ NEXT_PUBLIC_SUPABASE_URL: "x", NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "x", SUPABASE_SECRET_KEY: "x", CRON_SECRET: "x", SITE_LEADS_SECRET: "x", CREATIVE_IMPORT_SECRET: "x", META_APP_SECRET: "x", OPENAI_API_KEY: "x" });
  assert.deepEqual(autres.variablesProches, []);
  assert.deepEqual(diagnostiquer({ ANTHROPIC_APIKEY: "x", ANTHROPIC_KEY: "x" }).variablesProches, ["ANTHROPIC_APIKEY", "ANTHROPIC_KEY"]);
  assert.match(raisonIndisponible(d, true), /ANTROPIC_API_KEY, CLAUDE_KEY\. Le nom doit être exactement ANTHROPIC_API_KEY/);
});

test("raisons : désactivée, fournisseur inconnu, vide, aperçu, absente, disponible", () => {
  assert.match(raisonIndisponible(diagnostiquer({}), false), /désactivée/);
  assert.match(raisonIndisponible(diagnostiquer({ ANTHROPIC_API_KEY: "sk-ant-x", ESTIMATEUR_IA_FOURNISSEUR: "gpt" }), true), /« gpt ».*n'existe pas/);
  assert.match(raisonIndisponible(diagnostiquer({ ANTHROPIC_API_KEY: "" }), true), /existe sur ce serveur mais elle est vide/);
  assert.match(raisonIndisponible(diagnostiquer({ VERCEL_ENV: "preview" }), true), /version d'aperçu/);
  assert.match(raisonIndisponible(diagnostiquer({ VERCEL_ENV: "production" }), true), /ne voit pas la variable ANTHROPIC_API_KEY.*Redeploy/);
  assert.equal(raisonIndisponible(diagnostiquer({ ANTHROPIC_API_KEY: "sk-ant-x" }), true), "");
  // Une valeur vide pour le fournisseur ne bloque plus la lecture
  assert.equal(raisonIndisponible(diagnostiquer({ ANTHROPIC_API_KEY: "sk-ant-x", ESTIMATEUR_IA_FOURNISSEUR: "" }), true), "");
});

test("hébergement : environnement, projet, déploiement et version", () => {
  const d = diagnostiquer({ VERCEL_ENV: "production", VERCEL_PROJECT_PRODUCTION_URL: "perfect-stay-app-2ge2.vercel.app", VERCEL_URL: "x-abc.vercel.app", VERCEL_GIT_COMMIT_SHA: "9ac10103f872553d8e1d229f97c1b7c00fd5bbf1" });
  assert.deepEqual(d.hebergement, { environnement: "production", projetUrl: "perfect-stay-app-2ge2.vercel.app", deploiementUrl: "x-abc.vercel.app", commit: "9ac1010" });
  assert.equal(diagnostiquer({}).hebergement.environnement, "hors Vercel");
});
