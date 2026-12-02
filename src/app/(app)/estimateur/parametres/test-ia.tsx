"use client";

import { useState, useTransition } from "react";
import { FlaskConical } from "lucide-react";
import { buttonClass, Notice, Spinner } from "@/components/ui";
import { entier } from "@/lib/estimation/format";
import type { ResultatTestLecture } from "@/lib/marche/ia/test-lecture";
import { testerLectureIA } from "./actions";

/** Bouton de test de la lecture automatique (administrateur) : à lancer après avoir ajouté la clé dans Vercel. */
export function TestIA({ disponible, admin }: { disponible: boolean; admin: boolean }) {
  const [enCours, demarrer] = useTransition();
  const [r, setR] = useState<ResultatTestLecture | null>(null);

  return (
    <div className="space-y-2">
      {admin ? (
        <button
          type="button"
          disabled={enCours || !disponible}
          className={buttonClass("secondary", "sm")}
          onClick={() =>
            demarrer(async () => {
              setR(null);
              try {
                setR(await testerLectureIA());
              } catch {
                setR({ ok: false, etape: "appel", erreur: "Le test n'a pas abouti (délai dépassé ou connexion coupée). Réessayez.", secondes: 0 });
              }
            })
          }
        >
          {enCours ? <Spinner /> : <FlaskConical className="h-4 w-4" />} {enCours ? "Lecture du PDF de test… (10 à 60 s)" : "Tester la lecture automatique"}
        </button>
      ) : null}
      <p className="text-xs text-ink-3">Le test fait lire à l&apos;IA un petit PDF de démonstration (rien n&apos;est enregistré) et compare les chiffres lus à ceux écrits dedans. Il coûte quelques centimes.</p>
      {r?.ok ? (
        <Notice ton="ok">
          Lecture automatique opérationnelle : le PDF de test a été lu en {r.secondes.toString().replace(".", ",")} s par {r.modele}. Revenu annuel {entier(r.lu.bas ?? 0)} – {entier(r.lu.haut ?? 0)} {r.lu.devise}, prix moyen {entier(r.lu.adr ?? 0)}, occupation {r.lu.occupation} %, tous exacts, rien d&apos;inventé.
          {r.repliIndisponible ? " Attention : l'option de repli automatique n'est pas acceptée par votre compte, la lecture se fait sans elle." : ""}
          {r.repli ? " Le modèle de repli a pris le relais pour ce test." : ""}
        </Notice>
      ) : null}
      {r && !r.ok ? (
        <Notice ton="danger">
          {r.erreur}
          {r.ecarts?.length ? (
            <span className="mt-1 block">
              {r.ecarts.map((e) => (
                <span key={e} className="block">
                  • {e}
                </span>
              ))}
            </span>
          ) : null}
          {r.detail ? <span className="mt-1 block text-xs opacity-80">Détail technique : {r.detail}</span> : null}
        </Notice>
      ) : null}
    </div>
  );
}
