/*
  Module « Recrutement » : logique pure (sans base de données), testée dans recrutement.test.ts.

  Les postes se créent dans l'écran Recrutement (ils sont enregistrés en base, avec leur équipe / pôle).
  POUR MODIFIER LES LISTES, c'est ici :
  - CHECKLISTS   : les étapes d'onboarding de chaque poste, indexées par l'identifiant (code) du poste.
  - STATUTS      : les 5 statuts (leur identifiant est aussi contrôlé par la base de données).
  - La liste des équipes / pôles proposés est POLES, dans src/lib/modules.ts.
*/
import type { Ton } from "./crm.ts";

/* ------------------------------ Listes modifiables ------------------------------ */

/**
 * Étapes d'onboarding par poste. L'« id » de chaque étape est enregistré quand elle est cochée : ne le changez pas
 * pour une étape existante (changer le libellé est sans risque). Ajouter ou retirer une étape est sans risque aussi :
 * le « X/Y » ne compte que les étapes qui existent encore.
 * Une liste vide, ou un poste absent d'ici (un poste créé dans l'écran), = pas de check-list pour ce poste (à fournir plus tard).
 */
export const CHECKLISTS: Record<string, { id: string; libelle: string }[]> = {
  setter: [
    { id: "convention", libelle: "Convention / contrat auto-entrepreneur signé" },
    { id: "remuneration", libelle: "Conditions de rémunération confirmées par écrit (fixe + primes)" },
    { id: "whatsapp_equipe", libelle: "Ajouté au WhatsApp Business de l'équipe" },
    { id: "acces_crm", libelle: "Accès CRM Kommo créé et testé" },
    { id: "formation_offre", libelle: "Formation offre Perfect Stay faite" },
    { id: "script_appel", libelle: "Script d'appel et de qualification remis" },
    { id: "calendrier_rdv", libelle: "Accès au calendrier de prise de RDV configuré" },
    { id: "appels_shadow", libelle: "3 appels en écoute/shadow avec Amine réalisés" },
    { id: "objectifs_3_mois", libelle: "Objectifs des 3 premiers mois posés par écrit" },
    { id: "point_hebdo", libelle: "Point hebdo récurrent planifié" },
  ],
  menage: [],
  check_in: [],
};

/** Statuts (l'ordre est celui des boutons). Les statuts « finaux » descendent en bas de la liste. */
export const STATUTS = [
  { value: "nouveau", label: "Nouveau", ton: "neutre" },
  { value: "a_rappeler", label: "À rappeler", ton: "attention" },
  { value: "entretien", label: "Entretien", ton: "marque" },
  { value: "refuse", label: "Refusé", ton: "danger" },
  { value: "recrute", label: "Recruté", ton: "ok" },
] as const satisfies readonly { value: string; label: string; ton: Ton }[];

export type Statut = (typeof STATUTS)[number]["value"];
export const STATUT_PAR_DEFAUT: Statut = "nouveau";

/** Tri à égalité d'expérience et de note : false = le plus ancien d'abord (celui qui attend depuis le plus longtemps). */
export const DATE_RECENTE_D_ABORD = false;

export const libelleStatut = (v: string) => STATUTS.find((s) => s.value === v)?.label ?? v;
export const statutValide = (v: unknown): v is Statut => STATUTS.some((s) => s.value === v);

/* ------------------------------ Postes et équipes / pôles ------------------------------ */

export type Poste = { code: string; nom: string; pole: string };

export function lirePoste(l: Record<string, unknown>): Poste {
  return { code: String(l.code ?? ""), nom: String(l.nom ?? ""), pole: String(l.pole ?? "") };
}

/** Nom d'un poste à partir de son identifiant (l'identifiant lui-même si le poste n'existe plus). */
export const libellePoste = (postes: readonly Poste[], code: string) => postes.find((p) => p.code === code)?.nom ?? code;

/** Identifiants qu'un poste ne peut pas prendre (ils servent d'adresse : /recrutement/tous = tous les candidats). */
const CODES_RESERVES = ["tous"];

/** « Responsable Ménage » → « responsable_menage » (sans accents, en minuscules). Vide si le nom n'a aucune lettre ni chiffre latin. */
export function racineNom(nom: string): string {
  return nom
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 40)
    .replace(/_+$/, "");
}

/** Identifiant stable d'un nouveau poste, différent de tous ceux qui existent (setter, setter_2…). */
export function codePourPoste(nom: string, existants: readonly string[]): string {
  const base = racineNom(nom) || "poste";
  const pris = new Set([...existants, ...CODES_RESERVES]);
  if (!pris.has(base)) return base;
  for (let i = 2; ; i++) {
    const essai = `${base}_${i}`;
    if (!pris.has(essai)) return essai;
  }
}

/** Un autre poste porte-t-il déjà ce nom (sans tenir compte des majuscules ni des accents) ? */
export function nomDejaPris(nom: string, postes: readonly Poste[], ignorer?: string): boolean {
  const r = racineNom(nom);
  return r !== "" && postes.some((p) => p.code !== ignorer && racineNom(p.nom) === r);
}

/** Contrôle de la saisie d'un poste (côté serveur) : valeurs propres ou message d'erreur en français. */
export function validerPoste(s: { nom: string; pole: string }, poles: readonly string[]): { ok: true; valeur: { nom: string; pole: string } } | { ok: false; erreur: string } {
  const nom = String(s.nom ?? "").trim().replace(/\s+/g, " ");
  if (!nom) return { ok: false, erreur: "Indiquez le nom du poste." };
  if (nom.length > 100) return { ok: false, erreur: "Le nom du poste est trop long." };
  if (!poles.includes(s.pole)) return { ok: false, erreur: "Choisissez l'équipe ou le pôle." };
  return { ok: true, valeur: { nom, pole: s.pole } };
}

/** Postes regroupés par équipe / pôle, dans l'ordre de la liste des pôles ; seuls les pôles qui ont des postes sont renvoyés. */
export function grouperParPole<T extends { nom: string; pole: string }>(postes: readonly T[], poles: readonly string[]): { pole: string; postes: T[] }[] {
  const ordre = [...poles, ...[...new Set(postes.map((p) => p.pole))].filter((p) => !poles.includes(p))]; // un pôle retiré de la liste reste visible
  return ordre
    .map((pole) => ({ pole, postes: postes.filter((p) => p.pole === pole).sort((a, b) => a.nom.localeCompare(b.nom, "fr")) }))
    .filter((g) => g.postes.length > 0);
}

/* ------------------------------ Candidats ------------------------------ */

export type Candidat = {
  id: string;
  nom: string;
  telephone: string; // format national 06XXXXXXXX
  poste: string;
  note_vocale: number; // 0 à 5
  experience: boolean;
  poste_actuel: string; // ex. « serveuse », « étudiant » (facultatif)
  experience_poste: string; // ex. « 2 ans de télévente chez… » (facultatif)
  statut: Statut;
  notes: string;
  onboarding: string[]; // identifiants des étapes cochées
  date_ajout: string;
};

/** Ligne de la base → candidat sûr (onboarding en liste de textes, note bornée, statut connu). */
export function lireCandidat(l: Record<string, unknown>): Candidat {
  const note = Number(l.note_vocale);
  return {
    id: String(l.id),
    nom: String(l.nom ?? ""),
    telephone: String(l.telephone ?? ""),
    poste: String(l.poste ?? ""),
    note_vocale: Number.isInteger(note) ? Math.min(5, Math.max(0, note)) : 0,
    experience: Boolean(l.experience),
    poste_actuel: String(l.poste_actuel ?? ""),
    experience_poste: String(l.experience_poste ?? ""),
    statut: statutValide(l.statut) ? l.statut : STATUT_PAR_DEFAUT,
    notes: String(l.notes ?? ""),
    onboarding: Array.isArray(l.onboarding) ? l.onboarding.filter((x): x is string => typeof x === "string") : [],
    date_ajout: String(l.date_ajout ?? ""),
  };
}

/* ------------------------------ Téléphone marocain et WhatsApp ------------------------------ */

/**
 * Numéro marocain saisi n'importe comment → format national « 06XXXXXXXX » (ou null s'il n'est pas valide).
 * Accepte : 06 12 34 56 78, 06.12.34.56.78, +212 6 12 34 56 78, 00212612345678, 212612345678, +212 (0)6…, 612345678.
 * Mobiles (06, 07) et fixes (05).
 */
export function normaliserTelephone(brut: string): string | null {
  const t = brut.trim();
  let chiffres = t.replace(/\D/g, "");
  if (!chiffres) return null;
  if (chiffres.startsWith("00")) chiffres = chiffres.slice(2);
  let national: string;
  if (chiffres.startsWith("212")) {
    let reste = chiffres.slice(3);
    if (reste.startsWith("0") && reste.length === 10) reste = reste.slice(1); // « +212 (0)6… »
    national = `0${reste}`;
  } else if (chiffres.startsWith("0")) national = chiffres;
  else national = `0${chiffres}`; // 612345678
  return /^0[5-7]\d{8}$/.test(national) ? national : null;
}

/** 0612345678 → « 06 12 34 56 78 » */
export function formaterTelephone(national: string): string {
  const n = normaliserTelephone(national);
  return n ? n.replace(/(\d{2})(?=\d)/g, "$1 ").trim() : national;
}

/** Lien WhatsApp : https://wa.me/2126XXXXXXXX (indicatif sans « + » ni espaces). Chaîne vide si le numéro n'est pas valide. */
export function lienWhatsapp(telephone: string): string {
  const n = normaliserTelephone(telephone);
  return n ? `https://wa.me/212${n.slice(1)}` : "";
}

/* ------------------------------ Tri, filtres, compteurs ------------------------------ */

const rangStatut = (s: Statut) => (s === "recrute" ? 1 : s === "refuse" ? 2 : 0);

/**
 * Tri automatique : candidats actifs d'abord, puis expérience « oui », puis note vocale décroissante, puis date d'ajout.
 * « Recruté » puis « Refusé » sont relégués en bas.
 */
export function comparerCandidats(a: Candidat, b: Candidat): number {
  const parDate = Date.parse(a.date_ajout) - Date.parse(b.date_ajout);
  return (
    rangStatut(a.statut) - rangStatut(b.statut) ||
    Number(b.experience) - Number(a.experience) ||
    b.note_vocale - a.note_vocale ||
    (DATE_RECENTE_D_ABORD ? -parDate : parDate) ||
    a.nom.localeCompare(b.nom, "fr")
  );
}

export const trier = (liste: Candidat[]): Candidat[] => [...liste].sort(comparerCandidats);

export type Filtre = { statut: Statut | "tous"; poste: string | "tous" };

export function filtrer(liste: Candidat[], f: Filtre): Candidat[] {
  return trier(liste.filter((c) => (f.statut === "tous" || c.statut === f.statut) && (f.poste === "tous" || c.poste === f.poste)));
}

/** Compteurs des boutons de statut, calculés sur le poste choisi (pour qu'ils correspondent à ce qui s'affiche). */
export function compter(liste: Candidat[], poste: string | "tous"): Record<Statut | "tous", number> {
  const base = liste.filter((c) => poste === "tous" || c.poste === poste);
  const r = { tous: base.length } as Record<Statut | "tous", number>;
  for (const s of STATUTS) r[s.value] = base.filter((c) => c.statut === s.value).length;
  return r;
}

/** Nombre de candidats par poste puis par statut (pour la liste des postes). Statut inconnu : compté dans « tous » seulement. */
export function compterParPoste(lignes: readonly { poste: string; statut: unknown }[]): Record<string, Record<Statut | "tous", number>> {
  const r: Record<string, Record<Statut | "tous", number>> = {};
  for (const l of lignes) {
    const c = (r[l.poste] ??= { tous: 0, nouveau: 0, a_rappeler: 0, entretien: 0, refuse: 0, recrute: 0 });
    c.tous += 1;
    if (statutValide(l.statut)) c[l.statut] += 1;
  }
  return r;
}

/* ------------------------------ Onboarding ------------------------------ */

export const etapesDuPoste = (poste: string) => CHECKLISTS[poste] ?? [];

/** « X/Y étapes » : seules les étapes qui existent encore dans le modèle du poste comptent. */
export function progression(c: Pick<Candidat, "poste" | "onboarding">): { fait: number; total: number } {
  const etapes = etapesDuPoste(c.poste);
  return { fait: etapes.filter((e) => c.onboarding.includes(e.id)).length, total: etapes.length };
}

/** Nouvelle liste d'étapes cochées (étape inconnue pour ce poste : liste inchangée, null). */
export function basculerEtape(onboarding: string[], poste: string, etapeId: string, coche: boolean): string[] | null {
  if (!etapesDuPoste(poste).some((e) => e.id === etapeId)) return null;
  const sans = onboarding.filter((id) => id !== etapeId);
  return coche ? [...sans, etapeId] : sans;
}

/* ------------------------------ Saisie ------------------------------ */

export type Saisie = { nom: string; telephone: string; poste: string; note_vocale: number; experience: boolean; poste_actuel: string; experience_poste: string; notes: string; statut?: string };
export type SaisieValide = { nom: string; telephone: string; poste: string; note_vocale: number; experience: boolean; poste_actuel: string; experience_poste: string; notes: string; statut?: Statut };

/** Contrôle de la saisie (côté serveur) : renvoie les valeurs propres ou un message d'erreur en français. */
export function validerSaisie(s: Saisie): { ok: true; valeur: SaisieValide } | { ok: false; erreur: string } {
  const nom = String(s.nom ?? "").trim();
  if (!nom) return { ok: false, erreur: "Indiquez le nom du candidat." };
  if (nom.length > 160) return { ok: false, erreur: "Le nom est trop long." };
  const telephone = normaliserTelephone(String(s.telephone ?? ""));
  if (!telephone) return { ok: false, erreur: "Numéro marocain invalide : écrivez par exemple 06 12 34 56 78 ou +212 6 12 34 56 78." };
  // Format seulement : l'existence du poste est vérifiée côté serveur, contre la base.
  if (typeof s.poste !== "string" || !/^[a-z0-9_]{1,60}$/.test(s.poste)) return { ok: false, erreur: "Choisissez le poste." };
  const note = Number(s.note_vocale);
  if (!Number.isInteger(note) || note < 0 || note > 5) return { ok: false, erreur: "La note vocale va de 0 à 5." };
  if (s.statut !== undefined && !statutValide(s.statut)) return { ok: false, erreur: "Statut invalide." };
  return { ok: true, valeur: { nom, telephone, poste: s.poste, note_vocale: note, experience: Boolean(s.experience), poste_actuel: String(s.poste_actuel ?? "").trim().slice(0, 200), experience_poste: String(s.experience_poste ?? "").trim().slice(0, 1000), notes: String(s.notes ?? "").trim().slice(0, 4000), ...(s.statut !== undefined ? { statut: s.statut } : {}) } };
}
