"use client";

import { ChevronRight, Pencil, Plus, Users, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { Badge, buttonClass, Card, Field, Input, Notice, PageHeader, Select, Spinner } from "@/components/ui";
import { POLES } from "@/lib/modules";
import { grouperParPole, STATUTS, type Poste, type Statut } from "@/lib/recrutement";
import { enregistrerPoste, supprimerPoste } from "./actions";
import { essayer } from "./essayer";

type Compteurs = Record<Statut | "tous", number>;
const VIDE: Compteurs = { tous: 0, nouveau: 0, a_rappeler: 0, entretien: 0, refuse: 0, recrute: 0 };

/** Accueil du module : les postes, regroupés par équipe / pôle. Un clic sur un poste ouvre ses candidats. */
export function Postes({ postes, compteurs, modifiable }: { postes: Poste[]; compteurs: Record<string, Compteurs>; modifiable: boolean }) {
  const boite = useRef<HTMLDialogElement>(null);
  const [fiche, setFiche] = useState<{ poste?: Poste } | null>(null);
  const groupes = grouperParPole(postes, POLES);

  const ouvrir = (poste?: Poste) => {
    setFiche({ poste });
    boite.current?.showModal();
  };
  const fermer = () => boite.current?.close();

  return (
    <>
      <PageHeader
        titre="Recrutement"
        description="Les postes à pourvoir, par équipe ou pôle. Ouvrez un poste pour voir ses candidats."
        action={
          <div className="flex flex-wrap gap-2">
            {postes.length ? (
              <Link href="/recrutement/tous" className={buttonClass("secondary", "md")}>
                <Users className="h-4 w-4" /> Tous les candidats
              </Link>
            ) : null}
            {modifiable ? (
              <button type="button" onClick={() => ouvrir()} className={buttonClass("primary", "md")}>
                <Plus className="h-4 w-4" /> Poste
              </button>
            ) : null}
          </div>
        }
      />

      {groupes.length ? (
        <div className="space-y-7">
          {groupes.map((g) => (
            <section key={g.pole} aria-label={g.pole}>
              <h2 className="mb-2.5 flex items-center gap-2 text-sm font-semibold tracking-wide text-ink-2 uppercase">
                {g.pole}
                <span className="num rounded-full bg-sunken px-2 py-0.5 text-xs font-medium text-ink-2 normal-case">{g.postes.length}</span>
              </h2>
              <ul className="grid gap-3 sm:grid-cols-2">
                {g.postes.map((p) => {
                  const c = compteurs[p.code] ?? VIDE;
                  return (
                    <li key={p.code}>
                      <Card className="flex h-full items-stretch overflow-hidden">
                        <Link href={`/recrutement/${p.code}`} className="press flex min-w-0 flex-1 items-center gap-3 p-4 hover:bg-sunken/50">
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-[1.05rem] font-semibold">{p.nom}</span>
                            <span className="mt-0.5 block text-sm text-ink-2">{c.tous ? `${c.tous} candidat${c.tous > 1 ? "s" : ""}` : "Aucun candidat"}</span>
                            <span className="mt-2 flex flex-wrap gap-1.5 empty:hidden">
                              {STATUTS.filter((s) => s.value !== "refuse" && c[s.value] > 0).map((s) => (
                                <Badge key={s.value} ton={s.ton}>
                                  {s.label} <span className="num">{c[s.value]}</span>
                                </Badge>
                              ))}
                            </span>
                          </span>
                          <ChevronRight className="h-5 w-5 shrink-0 text-ink-3" aria-hidden="true" />
                        </Link>
                        {modifiable ? (
                          <button type="button" onClick={() => ouvrir(p)} aria-label={`Modifier le poste ${p.nom}`} title="Modifier" className="press grid w-12 shrink-0 place-items-center border-l border-line text-ink-3 hover:bg-sunken">
                            <Pencil className="h-4 w-4" />
                          </button>
                        ) : null}
                      </Card>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </div>
      ) : (
        <Card className="flex flex-col items-center px-6 py-14 text-center">
          <span className="grid h-14 w-14 place-items-center rounded-2xl bg-wine-50 text-wine-600">
            <Users className="h-7 w-7" />
          </span>
          <h2 className="mt-4 font-display text-xl font-semibold tracking-tight">Aucun poste pour l&apos;instant</h2>
          <p className="mt-1 max-w-md text-ink-2 text-pretty">{modifiable ? "Créez un poste, choisissez son équipe ou pôle, puis ajoutez ses candidats." : "Les postes créés apparaîtront ici."}</p>
          {modifiable ? (
            <button type="button" onClick={() => ouvrir()} className={buttonClass("primary", "md", "mt-5")}>
              <Plus className="h-4 w-4" /> Poste
            </button>
          ) : null}
        </Card>
      )}

      <dialog
        ref={boite}
        aria-label={fiche?.poste ? "Modifier le poste" : "Nouveau poste"}
        onClose={() => setFiche(null)}
        onClick={(e) => e.target === boite.current && fermer()}
        className="m-auto w-[min(28rem,calc(100vw-2rem))] rounded-2xl border border-line bg-surface p-0 shadow-pop backdrop:bg-aub-950/60"
      >
        <div className="flex items-center justify-between border-b border-line px-5 py-3">
          <h2 className="font-display text-lg font-semibold tracking-tight">{fiche?.poste ? "Modifier le poste" : "Nouveau poste"}</h2>
          <button type="button" onClick={fermer} aria-label="Fermer" className="press grid h-10 w-10 place-items-center rounded-lg text-ink-3 hover:bg-sunken">
            <X className="h-5 w-5" />
          </button>
        </div>
        {fiche ? <FormulairePoste poste={fiche.poste} candidats={fiche.poste ? (compteurs[fiche.poste.code]?.tous ?? 0) : 0} onTermine={fermer} /> : null}
      </dialog>
    </>
  );
}

function FormulairePoste({ poste, candidats, onTermine }: { poste?: Poste; candidats: number; onTermine: () => void }) {
  const router = useRouter();
  const [enCours, demarrer] = useTransition();
  const [erreur, setErreur] = useState("");
  const [confirmer, setConfirmer] = useState(false);

  function soumettre(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setErreur("");
    demarrer(async () => {
      const message = await essayer(() => enregistrerPoste({ code: poste?.code, nom: String(f.get("nom") ?? ""), pole: String(f.get("pole") ?? "") }));
      if (message) setErreur(message);
      else {
        onTermine();
        router.refresh();
      }
    });
  }

  function supprimer() {
    if (!poste) return;
    setErreur("");
    demarrer(async () => {
      const message = await essayer(() => supprimerPoste(poste.code));
      if (message) {
        setErreur(message);
        setConfirmer(false);
      } else {
        onTermine();
        router.refresh();
      }
    });
  }

  return (
    <form onSubmit={soumettre} className="space-y-4 p-5">
      <Field label="Nom du poste" htmlFor="poste-nom">
        <Input id="poste-nom" name="nom" defaultValue={poste?.nom} maxLength={100} autoComplete="off" autoFocus required placeholder="Ex. Setter, Agent de ménage…" />
      </Field>
      <Field label="Équipe / pôle" htmlFor="poste-pole">
        <Select id="poste-pole" name="pole" defaultValue={poste?.pole ?? ""} required>
          <option value="" disabled>
            Choisir…
          </option>
          {poste && !POLES.some((p) => p === poste.pole) ? <option value={poste.pole}>{poste.pole}</option> : null}
          {POLES.map((p) => (
            <option key={p} value={p}>
              {p}
            </option>
          ))}
        </Select>
      </Field>
      {erreur ? <Notice ton="danger">{erreur}</Notice> : null}
      <button type="submit" disabled={enCours} aria-busy={enCours} className={buttonClass("primary", "md", "w-full")}>
        {enCours ? <Spinner /> : null} Enregistrer
      </button>

      {poste ? (
        <div className="border-t border-line pt-4">
          {candidats > 0 ? (
            <p className="text-sm text-ink-3">
              Ce poste a {candidats} candidat{candidats > 1 ? "s" : ""} : pour le supprimer, supprimez-les ou changez leur poste d&apos;abord.
            </p>
          ) : confirmer ? (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-sm text-ink-2">Supprimer définitivement « {poste.nom} » ?</span>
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
              Supprimer ce poste
            </button>
          )}
        </div>
      ) : null}
    </form>
  );
}
