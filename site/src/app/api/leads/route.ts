import { NextResponse } from "next/server";
import { erreursParChamp, qualifier, schemaLead } from "@/lib/funnel";
import { envoyerVersKommo, kommoConfigure } from "@/lib/kommo";

/*
  Réception des demandes d'estimation.
  - Validation complète côté serveur (mêmes règles que le navigateur).
  - Anti-spam : champ piège, durée minimale de remplissage, limite de fréquence par adresse IP.
  - Transmission, vers une ou deux destinations :
      • Kommo (KOMMO_BASE_URL + KOMMO_TOKEN) : contact + fiche + note, voir lib/kommo.ts ;
      • l'application de gestion (LEAD_WEBHOOK_URL), en JSON.
    Le visiteur voit un succès si AU MOINS une destination a reçu la demande. Si aucune n'est
    configurée, ou si toutes échouent, la demande est REFUSÉE avec un message clair : on
    n'affiche jamais un succès pour une demande non transmise.
*/

const DUREE_MIN_MS = 4000;
const FENETRE_MS = 10 * 60 * 1000;
const MAX_PAR_FENETRE = 5;
const envois = new Map<string, number[]>();

function tropDeDemandes(ip: string) {
  const maintenant = Date.now();
  const recents = (envois.get(ip) ?? []).filter((t) => maintenant - t < FENETRE_MS);
  recents.push(maintenant);
  envois.set(ip, recents);
  return recents.length > MAX_PAR_FENETRE;
}

export async function POST(request: Request) {
  let corps: unknown;
  try {
    corps = await request.json();
  } catch {
    return NextResponse.json({ ok: false, erreur: "Requête invalide." }, { status: 400 });
  }

  const resultat = schemaLead.safeParse(corps);
  if (!resultat.success) {
    return NextResponse.json({ ok: false, erreur: "Certaines informations sont invalides.", champs: erreursParChamp(resultat.error) }, { status: 422 });
  }
  const lead = resultat.data;

  // Robot probable : on répond comme si tout allait bien, sans rien transmettre
  if (lead.site || lead.dureeMs < DUREE_MIN_MS) return NextResponse.json({ ok: true, mode: "ignore" });

  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "inconnue";
  if (tropDeDemandes(ip)) return NextResponse.json({ ok: false, erreur: "Trop de demandes. Réessayez dans quelques minutes." }, { status: 429 });

  const qualification = qualifier(lead);
  const charge = {
    recuLe: new Date().toISOString(),
    source: "site-vitrine",
    qualification,
    ...lead,
    site: undefined,
  };

  const webhook = process.env.LEAD_WEBHOOK_URL;
  if (!webhook && !kommoConfigure()) {
    console.error("[leads] Aucune destination configurée (KOMMO_* ou LEAD_WEBHOOK_URL) : demande refusée.");
    return NextResponse.json({ ok: false, erreur: "Notre formulaire est momentanément indisponible. Merci de réessayer un peu plus tard." }, { status: 503 });
  }

  const envoiWebhook = async () => {
    const r = await fetch(webhook as string, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...(process.env.LEAD_WEBHOOK_SECRET ? { Authorization: `Bearer ${process.env.LEAD_WEBHOOK_SECRET}` } : {}) },
      body: JSON.stringify(charge),
      signal: AbortSignal.timeout(8000),
    });
    if (!r.ok) throw new Error(String(r.status));
  };

  const taches: { nom: string; promesse: Promise<unknown> }[] = [];
  if (kommoConfigure()) taches.push({ nom: "kommo", promesse: envoyerVersKommo(lead, qualification) });
  if (webhook) taches.push({ nom: "webhook", promesse: envoiWebhook() });
  const bilans = await Promise.allSettled(taches.map((t) => t.promesse));
  bilans.forEach((b, i) => {
    if (b.status === "rejected") console.error(`[leads] échec de transmission (${taches[i].nom}) :`, b.reason);
  });
  if (!bilans.some((b) => b.status === "fulfilled")) {
    return NextResponse.json({ ok: false, erreur: "Votre demande n'a pas pu être envoyée. Réessayez dans un instant." }, { status: 502 });
  }
  return NextResponse.json({ ok: true, mode: "transmis", niveau: qualification.niveau });
}
