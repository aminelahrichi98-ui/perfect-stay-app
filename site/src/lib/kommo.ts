import type { Lead } from "@/lib/funnel";

/*
  Transmission d'une demande d'estimation vers Kommo (CRM).
  - Crée en une requête un contact (nom, téléphone, e-mail) et une fiche (lead) liée,
    étiquetée « Site web ».
  - Ajoute une note sur la fiche avec toutes les réponses du propriétaire, pour ne dépendre
    d'aucun champ personnalisé à créer d'avance dans Kommo.

  Variables d'environnement (à renseigner dans Vercel, jamais dans le code) :
  - KOMMO_BASE_URL     : adresse du compte, ex. https://perfectstay.kommo.com
  - KOMMO_TOKEN        : jeton longue durée d'une intégration privée Kommo
  - KOMMO_PIPELINE_ID  : (facultatif) identifiant de l'entonnoir de vente
  - KOMMO_STATUS_ID    : (facultatif) identifiant de l'étape d'entrée dans cet entonnoir
  Sans pipeline ni étape, Kommo place la fiche à l'étape « Leads entrants » de l'entonnoir principal.
*/

export function kommoConfigure() {
  return Boolean(process.env.KOMMO_BASE_URL && process.env.KOMMO_TOKEN);
}

type Qualification = { niveau: "prioritaire" | "standard"; raisons: string[] };

const LIBELLES_SITUATION = { longue: "Location longue durée", courte: "Location courte durée", vacant: "Vacant ou bientôt disponible" } as const;

/** Texte lisible de la note : une ligne par réponse utile. */
export function noteDemande(lead: Lead, q: Qualification): string {
  const { bien, situation, objectif, contact, ville, quartier } = lead;
  const lignes: string[] = [
    "Demande d'estimation reçue depuis le site Perfect Stay",
    `Priorité : ${q.niveau === "prioritaire" ? "PRIORITAIRE" : "standard"}${q.raisons.length ? ` (${q.raisons.join(" ; ")})` : ""}`,
    "",
    `Localisation : ${ville.ville === "Autre" ? ville.villeAutre : ville.ville}, ${quartier.quartier}`,
    `Bien : ${bien.typeBien}, ${bien.surface} m², ${bien.chambres} chambre(s), ${bien.capacite} voyageurs, ${bien.ameublement}`,
    `Équipements : ${bien.equipements.length ? bien.equipements.join(", ") : "aucun précisé"}`,
    `Situation : ${LIBELLES_SITUATION[situation.situation]}`,
  ];
  if (situation.situation === "courte") {
    lignes.push(
      `Revenu mensuel actuel : ${situation.revenuMensuel === "" || situation.revenuMensuel == null ? "non précisé" : `${situation.revenuMensuel} MAD`}`,
      `Taux d'occupation : ${situation.tauxOccupation === "" || situation.tauxOccupation == null ? "non précisé" : `${situation.tauxOccupation} %`}`,
      `Gestion actuelle : ${situation.gestionActuelle}`,
      `Principal défi : ${situation.defi}`,
    );
    if (situation.lienAnnonce) lignes.push(`Lien de l'annonce : ${situation.lienAnnonce}`);
  } else if (situation.situation === "longue") {
    lignes.push(
      `Loyer actuel : ${situation.loyer === "" || situation.loyer == null ? "non précisé" : `${situation.loyer} MAD`}`,
      `Occupation : ${situation.occupation}`,
      `Disponibilité : ${situation.disponibilite}`,
    );
  } else {
    lignes.push(`Disponibilité : ${situation.disponibilite}`, `Ameublement prévu : ${situation.ameublementPrevu}`, `Stratégie envisagée : ${situation.strategie}`);
  }
  lignes.push(`Objectifs : ${objectif.objectifs.join(", ")}`);
  if (contact.rendezVous) lignes.push(`RENDEZ-VOUS DEMANDÉ : à rappeler ${contact.creneau ? contact.creneau.toLowerCase() : "(créneau non précisé)"}`);
  if (lead.attribution && Object.keys(lead.attribution).length) lignes.push("", `Origine : ${Object.entries(lead.attribution).map(([k, v]) => `${k}=${v}`).join(", ")}`);
  return lignes.join("\n");
}

export function chargeKommo(lead: Lead, q: Qualification) {
  const { contact, ville, bien } = lead;
  const nomVille = ville.ville === "Autre" ? ville.villeAutre : ville.ville;
  const pipeline = Number(process.env.KOMMO_PIPELINE_ID);
  const statut = Number(process.env.KOMMO_STATUS_ID);
  return [
    {
      name: `${contact.prenom} ${contact.nom} · ${bien.typeBien} ${nomVille} (site)`,
      ...(pipeline ? { pipeline_id: pipeline } : {}),
      ...(statut ? { status_id: statut } : {}),
      _embedded: {
        tags: [{ name: "Site web" }, ...(q.niveau === "prioritaire" ? [{ name: "Prioritaire" }] : [])],
        contacts: [
          {
            first_name: contact.prenom,
            last_name: contact.nom,
            custom_fields_values: [
              { field_code: "PHONE", values: [{ value: contact.telephone, enum_code: "WORK" }] },
              { field_code: "EMAIL", values: [{ value: contact.email, enum_code: "WORK" }] },
            ],
          },
        ],
      },
    },
  ];
}

/** Envoie la demande à Kommo. Lève une erreur si Kommo refuse la fiche ; la note est facultative. */
export async function envoyerVersKommo(lead: Lead, q: Qualification) {
  const base = (process.env.KOMMO_BASE_URL ?? "").replace(/\/+$/, "");
  const entetes = { "Content-Type": "application/json", Authorization: `Bearer ${process.env.KOMMO_TOKEN}` };

  const r = await fetch(`${base}/api/v4/leads/complex`, { method: "POST", headers: entetes, body: JSON.stringify(chargeKommo(lead, q)), signal: AbortSignal.timeout(8000) });
  if (!r.ok) throw new Error(`Kommo ${r.status}`);
  const reponse = (await r.json()) as { id?: number }[];
  const idLead = reponse?.[0]?.id;
  if (!idLead) throw new Error("Kommo : identifiant de fiche absent");

  // Une note manquante ne doit pas faire perdre la demande : la fiche existe déjà.
  try {
    await fetch(`${base}/api/v4/leads/${idLead}/notes`, {
      method: "POST",
      headers: entetes,
      body: JSON.stringify([{ note_type: "common", params: { text: noteDemande(lead, q) } }]),
      signal: AbortSignal.timeout(8000),
    });
  } catch (e) {
    console.error("[kommo] note non ajoutée pour la fiche", idLead, e);
  }
  return idLead;
}
