"use client";

import { ChevronDown, ChevronLeft, MessageCircle, Pencil, Plus, Star, Trash2, UserSearch, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { Badge, buttonClass, Card, Field, Input, Notice, PageHeader, Select, Spinner, Textarea } from "@/components/ui";
import { cn } from "@/lib/cn";
import type { Ton } from "@/lib/crm";
import { formatJour, jourDepuisInstant } from "@/lib/dates";
import {
  basculerEtape,
  compter,
  etapesDuPoste,
  filtrer,
  formaterTelephone,
  libellePoste,
  libelleStatut,
  lienWhatsapp,
  progression,
  STATUTS,
  type Candidat,
  type Poste,
  type Statut,
} from "@/lib/recrutement";
import { changerStatut, cocherEtape, enregistrerCandidat, supprimerCandidat } from "./actions";
import { essayer } from "./essayer";

/** Couleur du bouton de statut quand il est le statut actuel du candidat. */
const STATUT_ACTIF: Record<Ton, string> = {
  neutre: "border-ink-2 bg-aub-200 text-ink",
  attention: "border-warn/50 bg-warn-bg text-warn",
  marque: "border-wine-500 bg-wine-100 text-wine-800",
  danger: "border-danger/50 bg-danger-bg text-danger",
  ok: "border-ok/50 bg-ok-bg text-ok",
};

const PILULE = "press inline-flex items-center gap-1.5 rounded-full border px-3.5 text-sm font-medium whitespace-nowrap disabled:cursor-not-allowed disabled:opacity-60";

type Annulation = { id: string; nom: string; ancien: Statut; nouveau: Statut };

/* ---------------------------------- Étoiles ---------------------------------- */

function Etoiles({ note }: { note: number }) {
  return (
    <span role="img" aria-label={`Note vocale : ${note} sur 5`} className="inline-flex items-center gap-0.5">
      {[1, 2, 3, 4, 5].map((n) => (
        <Star key={n} aria-hidden="true" className={cn("h-4 w-4", n <= note ? "fill-warn text-warn" : "text-line-strong")} />
      ))}
    </span>
  );
}

/* ---------------------------------- Écran ---------------------------------- */

/**
 * Page des candidats. `courant` = le poste ouvert depuis la liste des postes (page limitée à ce poste) ;
 * sans `courant`, tous les candidats de tous les postes, avec un filtre par poste.
 */
export function Candidats({ candidats, postes, courant, modifiable }: { candidats: Candidat[]; postes: Poste[]; courant?: Poste; modifiable: boolean }) {
  const router = useRouter();
  const boite = useRef<HTMLDialogElement>(null);
  const [, demarrer] = useTransition();

  // Copie locale pour que les changements s'affichent tout de suite (la base est mise à jour juste après).
  const [liste, setListe] = useState(candidats);
  const [recues, setRecues] = useState(candidats);
  if (recues !== candidats) {
    setRecues(candidats);
    setListe(candidats);
  }

  const [statut, setStatut] = useState<Statut | "tous">("tous");
  const [poste, setPoste] = useState<string>("tous");
  const [ouverts, setOuverts] = useState<string[]>([]);
  const [erreur, setErreur] = useState("");
  const [annulation, setAnnulation] = useState<Annulation | null>(null);
  const [fiche, setFiche] = useState<{ candidat?: Candidat } | null>(null);

  const posteAffiche = courant ? courant.code : poste;
  const compteurs = compter(liste, posteAffiche);
  const visibles = filtrer(liste, { statut, poste: posteAffiche });
  const peutAjouter = modifiable && postes.length > 0;

  const ouvrirFiche = (candidat?: Candidat) => {
    setFiche({ candidat });
    boite.current?.showModal();
  };
  const fermerFiche = () => boite.current?.close();

  function enregistrerStatut(c: Candidat, s: Statut, annulable: boolean) {
    setErreur("");
    setListe((l) => l.map((x) => (x.id === c.id ? { ...x, statut: s } : x)));
    setAnnulation(annulable ? { id: c.id, nom: c.nom, ancien: c.statut, nouveau: s } : null);
    if (s === "recrute" && etapesDuPoste(c.poste).length) setOuverts((o) => (o.includes(c.id) ? o : [...o, c.id]));
    demarrer(async () => {
      const message = await essayer(() => changerStatut(c.id, s));
      if (message) {
        setErreur(message);
        setAnnulation(null);
      }
      router.refresh();
    });
  }

  function cocher(c: Candidat, etapeId: string, coche: boolean) {
    const suite = basculerEtape(c.onboarding, c.poste, etapeId, coche);
    if (!suite) return;
    setErreur("");
    setListe((l) => l.map((x) => (x.id === c.id ? { ...x, onboarding: suite } : x)));
    demarrer(async () => {
      const message = await essayer(() => cocherEtape(c.id, etapeId, coche));
      if (message) setErreur(message);
      router.refresh();
    });
  }

  const basculerOuvert = (id: string) => setOuverts((o) => (o.includes(id) ? o.filter((x) => x !== id) : [...o, id]));

  function apresEnregistrement(posteSaisi: string, creation: boolean) {
    fermerFiche();
    if (creation) {
      // Le nouveau candidat est « Nouveau » : on s'assure qu'il est visible dans la liste affichée.
      if (statut !== "tous" && statut !== "nouveau") setStatut("tous");
      if (!courant && poste !== "tous" && poste !== posteSaisi) setPoste("tous");
    }
    router.refresh();
  }

  return (
    <>
      <Link href="/recrutement" className="press -mt-2 mb-3 inline-flex min-h-9 items-center gap-1 rounded-lg pr-2 text-sm font-medium text-ink-2 hover:text-ink">
        <ChevronLeft className="h-4 w-4" /> Tous les postes
      </Link>
      <PageHeader
        titre={courant ? courant.nom : "Tous les candidats"}
        description={courant ? `${courant.pole} · Candidats, notes vocales et onboarding des recrutés.` : "Les candidats de tous les postes."}
        action={
          peutAjouter ? (
            <button type="button" onClick={() => ouvrirFiche()} className={buttonClass("primary", "md")}>
              <Plus className="h-4 w-4" /> Candidat
            </button>
          ) : null
        }
      />

      {liste.length ? (
        <div className="space-y-4">
          {/* Filtres : statut (avec compteur) puis poste */}
          <div className="space-y-2">
            <div role="group" aria-label="Filtrer par statut" className="flex flex-wrap gap-2">
              {[{ value: "tous" as const, label: "Tous" }, ...STATUTS].map((s) => {
                const actif = statut === s.value;
                return (
                  <button
                    key={s.value}
                    type="button"
                    aria-pressed={actif}
                    onClick={() => setStatut(s.value)}
                    className={cn(PILULE, "h-10", actif ? "border-wine-600 bg-wine-600 text-white shadow-card" : "border-line-strong bg-surface text-ink-2 hover:bg-sunken")}
                  >
                    {s.label}
                    <span className={cn("num rounded-full px-1.5 text-xs", actif ? "bg-white/20 text-white" : "bg-sunken text-ink-2")}>{compteurs[s.value]}</span>
                  </button>
                );
              })}
            </div>
            {courant ? null : (
              <div role="group" aria-label="Filtrer par poste" className="flex flex-wrap items-center gap-2">
                <span className="text-sm text-ink-3">Poste</span>
                {[{ code: "tous", nom: "Tous" }, ...postes].map((p) => (
                  <button
                    key={p.code}
                    type="button"
                    aria-pressed={poste === p.code}
                    onClick={() => setPoste(p.code)}
                    className={cn(PILULE, "h-9", poste === p.code ? "border-wine-600 bg-wine-50 font-semibold text-wine-800" : "border-line bg-surface text-ink-2 hover:bg-sunken")}
                  >
                    {p.nom}
                  </button>
                ))}
              </div>
            )}
          </div>

          {erreur ? <Notice ton="danger">{erreur}</Notice> : null}
          {annulation ? (
            <div role="status" className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-sunken px-4 py-2.5 text-sm text-ink-2">
              <span>
                {annulation.nom} est passé en « {libelleStatut(annulation.nouveau)} ».
              </span>
              <button
                type="button"
                onClick={() => {
                  const c = liste.find((x) => x.id === annulation.id);
                  if (c) enregistrerStatut(c, annulation.ancien, false);
                }}
                className="press rounded-lg px-2 py-1 font-medium text-wine-700 hover:bg-surface"
              >
                Annuler
              </button>
            </div>
          ) : null}

          {visibles.length ? (
            <ul className="space-y-3">
              {visibles.map((c) => (
                <Ligne key={c.id} c={c} nomPoste={libellePoste(postes, c.poste)} afficherPoste={!courant} modifiable={modifiable} ouvert={ouverts.includes(c.id)} onBasculer={() => basculerOuvert(c.id)} onStatut={(s) => enregistrerStatut(c, s, true)} onCocher={(id, v) => cocher(c, id, v)} onModifier={() => ouvrirFiche(c)} />
              ))}
            </ul>
          ) : (
            <Card className="px-6 py-10 text-center text-ink-2">Aucun candidat dans cette sélection.</Card>
          )}
        </div>
      ) : (
        <Card className="flex flex-col items-center px-6 py-14 text-center">
          <span className="grid h-14 w-14 place-items-center rounded-2xl bg-wine-50 text-wine-600">
            <UserSearch className="h-7 w-7" />
          </span>
          <h2 className="mt-4 font-display text-xl font-semibold tracking-tight">Aucun candidat pour l&apos;instant</h2>
          <p className="mt-1 max-w-md text-ink-2 text-pretty">
            {peutAjouter ? "Ajoutez chaque candidat après sa note vocale : nom, numéro, poste et note. La liste se trie toute seule." : modifiable ? "Créez d'abord un poste dans la liste des postes." : "Les candidats ajoutés apparaîtront ici."}
          </p>
          {peutAjouter ? (
            <button type="button" onClick={() => ouvrirFiche()} className={buttonClass("primary", "md", "mt-5")}>
              <Plus className="h-4 w-4" /> Candidat
            </button>
          ) : null}
        </Card>
      )}

      <dialog
        ref={boite}
        aria-label={fiche?.candidat ? "Modifier le candidat" : "Nouveau candidat"}
        onClose={() => setFiche(null)}
        onClick={(e) => e.target === boite.current && fermerFiche()}
        className="m-auto w-[min(32rem,calc(100vw-2rem))] rounded-2xl border border-line bg-surface p-0 shadow-pop backdrop:bg-aub-950/60"
      >
        <div className="flex items-center justify-between border-b border-line px-5 py-3">
          <h2 className="font-display text-lg font-semibold tracking-tight">{fiche?.candidat ? "Modifier le candidat" : "Nouveau candidat"}</h2>
          <button type="button" onClick={fermerFiche} aria-label="Fermer" className="press grid h-10 w-10 place-items-center rounded-lg text-ink-3 hover:bg-sunken">
            <X className="h-5 w-5" />
          </button>
        </div>
        {fiche ? <FormulaireCandidat candidat={fiche.candidat} postes={postes} posteParDefaut={courant ? courant.code : poste !== "tous" ? poste : postes[0].code} onEnregistre={apresEnregistrement} onAnnuler={fermerFiche} /> : null}
      </dialog>
    </>
  );
}

/* ---------------------------------- Ligne de candidat ---------------------------------- */

function Ligne({
  c,
  nomPoste,
  afficherPoste,
  modifiable,
  ouvert,
  onBasculer,
  onStatut,
  onCocher,
  onModifier,
}: {
  c: Candidat;
  nomPoste: string;
  afficherPoste: boolean;
  modifiable: boolean;
  ouvert: boolean;
  onBasculer: () => void;
  onStatut: (s: Statut) => void;
  onCocher: (etapeId: string, coche: boolean) => void;
  onModifier: () => void;
}) {
  const whatsapp = lienWhatsapp(c.telephone);
  const etapes = etapesDuPoste(c.poste);
  const { fait, total } = progression(c);
  const termine = total > 0 && fait === total;
  const statutDef = STATUTS.find((s) => s.value === c.statut);

  return (
    <li>
      <Card className={cn("overflow-hidden", c.statut === "refuse" && "bg-sunken/60")}>
        <div className="flex flex-wrap items-start gap-x-4 gap-y-3 p-4">
          <div className="min-w-0 flex-1 basis-40">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <h2 className={cn("truncate text-[1.05rem] font-semibold", c.statut === "refuse" && "text-ink-2")}>{c.nom}</h2>
              {afficherPoste ? <Badge ton="marque">{nomPoste}</Badge> : null}
              {c.experience ? <Badge ton="ok">Expérience</Badge> : <Badge>Sans expérience</Badge>}
            </div>
            <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-ink-2">
              <Etoiles note={c.note_vocale} />
              <span className="num">{formaterTelephone(c.telephone)}</span>
              <span className="text-ink-3">Ajouté le {formatJour(jourDepuisInstant(c.date_ajout))}</span>
            </div>
            {c.poste_actuel || c.experience_poste ? (
              <dl className="mt-2 space-y-0.5 text-sm text-ink-2">
                {c.poste_actuel ? (
                  <div>
                    <dt className="inline font-medium text-ink">Poste actuel : </dt>
                    <dd className="inline">{c.poste_actuel}</dd>
                  </div>
                ) : null}
                {c.experience_poste ? (
                  <div>
                    <dt className="inline font-medium text-ink">Expérience : </dt>
                    <dd className="inline whitespace-pre-line">{c.experience_poste}</dd>
                  </div>
                ) : null}
              </dl>
            ) : null}
            {c.notes ? <p className="mt-2 text-sm whitespace-pre-line text-ink-2 text-pretty">{c.notes}</p> : null}
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            {whatsapp ? (
              <a href={whatsapp} target="_blank" rel="noopener noreferrer" aria-label={`Ouvrir WhatsApp avec ${c.nom}`} title="Ouvrir WhatsApp" className="press grid h-11 w-11 place-items-center rounded-full bg-ok-bg text-ok hover:brightness-95">
                <MessageCircle className="h-5 w-5" />
              </a>
            ) : null}
            {modifiable ? (
              <button type="button" onClick={onModifier} aria-label={`Modifier ${c.nom}`} title="Modifier" className="press grid h-11 w-11 place-items-center rounded-full text-ink-3 hover:bg-sunken">
                <Pencil className="h-4 w-4" />
              </button>
            ) : null}
          </div>
        </div>

        {/* Statut : un clic suffit, sans ouvrir de formulaire */}
        <div className="border-t border-line bg-sunken/40 px-4 py-2.5">
          {modifiable ? (
            <div role="group" aria-label={`Statut de ${c.nom}`} className="flex flex-wrap gap-1.5">
              {STATUTS.map((s) => {
                const actif = c.statut === s.value;
                return (
                  <button key={s.value} type="button" aria-pressed={actif} onClick={() => onStatut(s.value)} className={cn(PILULE, "h-9", actif ? cn(STATUT_ACTIF[s.ton], "font-semibold") : "border-line-strong bg-surface text-ink-2 hover:bg-sunken")}>
                    {s.label}
                  </button>
                );
              })}
            </div>
          ) : (
            <Badge ton={statutDef?.ton}>{statutDef?.label}</Badge>
          )}
        </div>

        {/* Onboarding du recruté */}
        {c.statut === "recrute" ? (
          etapes.length ? (
            <div className="border-t border-line">
              <button type="button" onClick={onBasculer} aria-expanded={ouvert} className="press flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-sunken/60">
                <span className="min-w-0 flex-1">
                  <span className={cn("block text-sm font-medium", termine ? "text-ok" : "text-ink")}>
                    {fait}/{total} étapes complétées
                  </span>
                  <span className="mt-1.5 block h-1.5 overflow-hidden rounded-full bg-sunken" aria-hidden="true">
                    <span className={cn("block h-full rounded-full transition-[width] duration-300", termine ? "bg-ok" : "bg-wine-600")} style={{ width: `${(fait / total) * 100}%` }} />
                  </span>
                </span>
                <ChevronDown className={cn("h-5 w-5 shrink-0 text-ink-3 transition-transform", ouvert && "rotate-180")} />
              </button>
              {ouvert ? (
                <ul className="border-t border-line px-2 py-1">
                  {etapes.map((e) => {
                    const coche = c.onboarding.includes(e.id);
                    return (
                      <li key={e.id}>
                        <label className={cn("flex min-h-11 items-start gap-3 rounded-lg px-2 py-2.5", modifiable ? "cursor-pointer hover:bg-sunken/60" : "cursor-default")}>
                          <input type="checkbox" checked={coche} disabled={!modifiable} onChange={(ev) => onCocher(e.id, ev.target.checked)} className="mt-0.5 h-5 w-5 shrink-0 rounded accent-[var(--color-wine-600)]" />
                          <span className={cn("text-[0.95rem] leading-snug", coche && "text-ink-3 line-through")}>{e.libelle}</span>
                        </label>
                      </li>
                    );
                  })}
                </ul>
              ) : null}
            </div>
          ) : (
            <p className="border-t border-line px-4 py-3 text-sm text-ink-3">Pas encore de check-list d&apos;onboarding pour le poste « {nomPoste} ».</p>
          )
        ) : null}
      </Card>
    </li>
  );
}

/* ---------------------------------- Formulaire d'ajout / de modification ---------------------------------- */

function FormulaireCandidat({ candidat, postes, posteParDefaut, onEnregistre, onAnnuler }: { candidat?: Candidat; postes: Poste[]; posteParDefaut: string; onEnregistre: (poste: string, creation: boolean) => void; onAnnuler: () => void }) {
  const router = useRouter();
  const [enCours, demarrer] = useTransition();
  const [note, setNote] = useState(candidat?.note_vocale ?? 0);
  const [experience, setExperience] = useState(candidat?.experience ?? false);
  const [erreur, setErreur] = useState("");
  const [confirmer, setConfirmer] = useState(false);

  function soumettre(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const v = (k: string) => String(f.get(k) ?? "");
    setErreur("");
    demarrer(async () => {
      const message = await essayer(() => enregistrerCandidat({ id: candidat?.id, nom: v("nom"), telephone: v("telephone"), poste: v("poste"), note_vocale: note, experience, poste_actuel: v("poste_actuel"), experience_poste: v("experience_poste"), notes: v("notes") }));
      if (message) setErreur(message);
      else onEnregistre(v("poste"), !candidat);
    });
  }

  function supprimer() {
    if (!candidat) return;
    demarrer(async () => {
      const message = await essayer(() => supprimerCandidat(candidat.id));
      if (message) setErreur(message);
      else {
        onAnnuler();
        router.refresh();
      }
    });
  }

  return (
    <form onSubmit={soumettre} className="space-y-4 p-5">
      <Field label="Nom" htmlFor="cand-nom">
        <Input id="cand-nom" name="nom" defaultValue={candidat?.nom} maxLength={160} autoComplete="off" autoFocus required />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Téléphone" htmlFor="cand-tel" hint="06 12 34 56 78 ou +212 6 12 34 56 78">
          <Input id="cand-tel" name="telephone" type="tel" inputMode="tel" defaultValue={candidat ? formaterTelephone(candidat.telephone) : ""} autoComplete="off" className="num" required />
        </Field>
        <Field label="Poste" htmlFor="cand-poste">
          <Select id="cand-poste" name="poste" defaultValue={candidat?.poste ?? posteParDefaut}>
            {postes.map((p) => (
              <option key={p.code} value={p.code}>
                {p.nom}
              </option>
            ))}
          </Select>
        </Field>
      </div>

      <fieldset className="space-y-1.5">
        <legend className="block text-sm font-medium text-ink">Note vocale</legend>
        <div className="flex items-center gap-1">
          {[0, 1, 2, 3, 4, 5].map((n) => (
            <label key={n} className="cursor-pointer">
              <input type="radio" name="note" value={n} checked={note === n} onChange={() => setNote(n)} className="peer sr-only" />
              {n === 0 ? (
                <span className="grid h-11 min-w-11 place-items-center rounded-lg px-2 text-sm text-ink-3 hover:bg-sunken peer-checked:bg-sunken peer-checked:font-semibold peer-checked:text-ink peer-focus-visible:ring-2 peer-focus-visible:ring-wine-500">0</span>
              ) : (
                <span className="grid h-11 w-11 place-items-center rounded-lg hover:bg-sunken peer-focus-visible:ring-2 peer-focus-visible:ring-wine-500">
                  <Star aria-hidden="true" className={cn("h-6 w-6", n <= note ? "fill-warn text-warn" : "text-line-strong")} />
                  <span className="sr-only">{n} sur 5</span>
                </span>
              )}
            </label>
          ))}
          <span className="num ml-2 text-sm text-ink-2">{note}/5</span>
        </div>
      </fieldset>

      <label className="flex min-h-11 cursor-pointer items-center gap-3">
        <input type="checkbox" checked={experience} onChange={(e) => setExperience(e.target.checked)} className="h-5 w-5 rounded accent-[var(--color-wine-600)]" />
        <span className="text-[0.95rem]">A de l&apos;expérience pour ce poste</span>
      </label>

      <Field label="Poste actuel" htmlFor="cand-actuel">
        <Input id="cand-actuel" name="poste_actuel" defaultValue={candidat?.poste_actuel} maxLength={200} autoComplete="off" placeholder="Ex. serveuse, étudiant, téléconseillère chez…" />
      </Field>
      <Field label="Expérience liée au poste" htmlFor="cand-exp">
        <Textarea id="cand-exp" name="experience_poste" defaultValue={candidat?.experience_poste} rows={2} maxLength={1000} className="min-h-16" placeholder="Ex. 2 ans de télévente, 6 mois de prise de RDV…" />
      </Field>

      <Field label="Notes" htmlFor="cand-notes" hint="Disponibilité, salaire demandé, ressenti…">
        <Textarea id="cand-notes" name="notes" defaultValue={candidat?.notes} rows={3} maxLength={4000} />
      </Field>

      {erreur ? <Notice ton="danger">{erreur}</Notice> : null}
      <button type="submit" disabled={enCours} aria-busy={enCours} className={buttonClass("primary", "md", "w-full")}>
        {enCours ? <Spinner /> : null} Enregistrer
      </button>

      {candidat ? (
        <div className="border-t border-line pt-4">
          {confirmer ? (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-sm text-ink-2">Supprimer définitivement {candidat.nom} ?</span>
              <span className="flex gap-2">
                <button type="button" onClick={() => setConfirmer(false)} className={buttonClass("ghost", "sm")}>
                  Non
                </button>
                <button type="button" onClick={supprimer} disabled={enCours} className={buttonClass("danger", "sm")}>
                  Oui, supprimer
                </button>
              </span>
            </div>
          ) : (
            <button type="button" onClick={() => setConfirmer(true)} className={buttonClass("danger", "sm")}>
              <Trash2 className="h-4 w-4" /> Supprimer ce candidat
            </button>
          )}
        </div>
      ) : null}
    </form>
  );
}
