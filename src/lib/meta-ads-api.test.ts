import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { test } from "node:test";
import { creerClientMeta, ErreurMeta, VERSION_GRAPH_ADS, type ConfigMeta } from "./meta-ads-api.ts";

const CONFIG: ConfigMeta = { token: "JETON_SECRET_DE_TEST", compte: "act_1234567890", version: VERSION_GRAPH_ADS, secretApp: null };
const sansAttente = async () => {};

type Reponse = { status?: number; json?: unknown; erreurReseau?: boolean };
/** Faux serveur Meta : répond dans l'ordre aux appels et garde les adresses demandées. */
function faux(reponses: Reponse[]) {
  const appels: URL[] = [];
  const f = (async (adresse: string | URL | Request) => {
    appels.push(new URL(String(adresse)));
    const r = reponses[Math.min(appels.length - 1, reponses.length - 1)];
    if (r.erreurReseau) throw new TypeError(`fetch failed ${String(adresse)}`);
    const status = r.status ?? 200;
    return new Response(JSON.stringify(r.json ?? {}), { status, headers: { "content-type": "application/json" } });
  }) as typeof fetch;
  return { f, appels };
}
const client = (r: Reponse[], config: ConfigMeta = CONFIG) => {
  const s = faux(r);
  return { ...s, c: creerClientMeta(config, { fetch: s.f, attendre: sansAttente }) };
};

test("compte : nom, devise et fuseau ; requête en lecture avec le jeton dans l'adresse", async () => {
  const { c, appels } = client([{ json: { name: "Perfect Stay", currency: "mad", timezone_name: "Africa/Casablanca", account_status: 1 } }]);
  assert.deepEqual(await c.compte(), { nom: "Perfect Stay", devise: "MAD", fuseau: "Africa/Casablanca", etat: 1 });
  assert.equal(appels[0].origin, "https://graph.facebook.com");
  assert.equal(appels[0].pathname, "/v26.0/act_1234567890");
  assert.equal(appels[0].searchParams.get("access_token"), "JETON_SECRET_DE_TEST");
  assert.equal(appels[0].searchParams.get("fields"), "name,currency,timezone_name,account_status");
});

test("compte : une devise absente est refusée plutôt qu'inventée", async () => {
  const { c } = client([{ json: { name: "X" } }]);
  await assert.rejects(c.compte(), /devise du compte publicitaire/);
});

test("insights : une ligne par publicité et par jour, pages suivantes lues seulement chez Meta", async () => {
  const suite = "https://graph.facebook.com/v26.0/act_1234567890/insights?after=ABC&access_token=JETON_SECRET_DE_TEST";
  const { c, appels } = client([
    { json: { data: [{ ad_id: "1" }, { ad_id: "2" }], paging: { next: suite } } },
    { json: { data: [{ ad_id: "3" }], paging: { next: "https://evil.test/v26.0/x" } } },
  ]);
  const r = await c.insights("2026-11-29", "2026-12-12");
  assert.equal(r.donnees.length, 3);
  assert.equal(r.tronque, true, "la page suivante hors de Meta n'est pas suivie et le dit");
  assert.equal(appels.length, 2);
  assert.equal(appels[0].searchParams.get("level"), "ad");
  assert.equal(appels[0].searchParams.get("time_increment"), "1");
  assert.deepEqual(JSON.parse(appels[0].searchParams.get("time_range")!), { since: "2026-11-29", until: "2026-12-12" });
  assert.ok(appels[0].searchParams.get("fields")!.includes("inline_link_clicks"));
  assert.equal(appels[1].searchParams.get("after"), "ABC");
});

test("insights : liste complète sans page suivante", async () => {
  const { c } = client([{ json: { data: [{ ad_id: "1" }] } }]);
  assert.deepEqual(await c.insights("2026-12-01", "2026-12-02"), { donnees: [{ ad_id: "1" }], tronque: false });
});

test("annonces : nom, campagne, ensemble, état et image (https uniquement)", async () => {
  const { c } = client([
    {
      json: {
        data: [
          { id: "120210000000001", name: "Audit V1", effective_status: "ACTIVE", adset: { id: "5", name: "Casa" }, campaign: { id: "7", name: "Audit" }, creative: { thumbnail_url: "https://cdn.test/t.jpg", image_url: "https://cdn.test/i.jpg" } },
          { id: "120210000000002", name: "Sans image", creative: { thumbnail_url: "http://cdn.test/t.jpg" } },
          { id: "pas-un-id", name: "Ignorée" },
        ],
      },
    },
  ]);
  const r = await c.annonces();
  assert.equal(r.annonces.length, 2);
  assert.deepEqual(r.annonces[0], { adId: "120210000000001", nom: "Audit V1", statut: "ACTIVE", ensembleId: "5", ensembleNom: "Casa", campagneId: "7", campagneNom: "Audit", miniature: "https://cdn.test/i.jpg" });
  assert.equal(r.annonces[1].miniature, "", "une image en http n'est pas retenue");
});

test("erreur du jeton : expliquée, jamais réessayée, sans jeton dans le message", async () => {
  const { c, appels } = client([{ status: 400, json: { error: { message: "Error validating access token: Session has expired", type: "OAuthException", code: 190, error_subcode: 463, fbtrace_id: "ABC123" } } }]);
  await assert.rejects(c.compte(), (e: unknown) => {
    assert.ok(e instanceof ErreurMeta);
    assert.equal(e.detail.code, 190);
    assert.equal(e.detail.sousCode, 463);
    assert.equal(e.trace, "ABC123");
    assert.match(e.message, /jeton/);
    assert.doesNotMatch(e.message, /JETON_SECRET_DE_TEST/);
    return true;
  });
  assert.equal(appels.length, 1);
});

test("erreur passagère : nouvel essai, puis succès", async () => {
  const { c, appels } = client([{ status: 500, json: { error: { message: "Service temporarily unavailable", code: 2 } } }, { status: 400, json: { error: { message: "Calls to this api have exceeded the rate limit", code: 17 } } }, { json: { name: "X", currency: "MAD" } }]);
  assert.equal((await c.compte()).devise, "MAD");
  assert.equal(appels.length, 3);
});

test("erreur passagère persistante : abandon après 3 essais avec explication", async () => {
  const { c, appels } = client([{ status: 500, json: { error: { message: "down", code: 2 } } }]);
  await assert.rejects(c.compte(), /momentanément indisponible/);
  assert.equal(appels.length, 3);
});

test("panne réseau : message sans adresse ni jeton", async () => {
  const { c } = client([{ erreurReseau: true }]);
  await assert.rejects(c.compte(), (e: unknown) => {
    assert.ok(e instanceof ErreurMeta);
    assert.equal(e.detail.status, 0);
    assert.doesNotMatch(e.message, /JETON_SECRET_DE_TEST|access_token|graph\.facebook/);
    return true;
  });
});

test("preuve de clé secrète : ajoutée seulement si Meta l'exige, puis pour tous les appels suivants", async () => {
  const config = { ...CONFIG, secretApp: "SECRET_APP" };
  const attendue = createHmac("sha256", "SECRET_APP").update(CONFIG.token).digest("hex");
  const { c, appels } = client([{ status: 400, json: { error: { message: "Invalid appsecret_proof provided in the API argument", code: 100 } } }, { json: { name: "X", currency: "MAD" } }, { json: { data: [] } }], config);
  await c.compte();
  assert.equal(appels[0].searchParams.get("appsecret_proof"), null);
  assert.equal(appels[1].searchParams.get("appsecret_proof"), attendue);
  await c.insights("2026-12-01", "2026-12-02");
  assert.equal(appels[2].searchParams.get("appsecret_proof"), attendue);
});

test("sans clé secrète d'application, l'exigence de preuve reste une erreur claire", async () => {
  const { c, appels } = client([{ status: 400, json: { error: { message: "Invalid appsecret_proof provided in the API argument", code: 100 } } }]);
  await assert.rejects(c.compte(), /META_AD_ACCOUNT_ID|appsecret_proof/);
  assert.equal(appels.length, 1);
});

test("lecture seule : toutes les requêtes sont des GET", async () => {
  const methodes: string[] = [];
  const f = (async (_a: string | URL | Request, init?: RequestInit) => {
    methodes.push(init?.method ?? "GET");
    return new Response(JSON.stringify({ data: [], name: "X", currency: "MAD" }), { status: 200 });
  }) as typeof fetch;
  const c = creerClientMeta(CONFIG, { fetch: f, attendre: sansAttente });
  await c.compte();
  await c.insights("2026-12-01", "2026-12-02");
  await c.annonces();
  await c.resumeSeptJours();
  assert.deepEqual([...new Set(methodes)], ["GET"]);
});
