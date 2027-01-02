"use client";

import { PlugZap, RefreshCw } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { buttonClass, Notice, Spinner } from "@/components/ui";
import { cn } from "@/lib/cn";
import type { EtapeDiagnostic } from "@/lib/meta-ads-serveur";
import { actualiserMeta, testerMeta } from "./actions";

const PANNE = "L'opération a échoué (connexion ?). Réessayez dans un instant.";

export function BoutonsMeta({ modifiable }: { modifiable: boolean }) {
  const router = useRouter();
  const [enCours, demarrer] = useTransition();
  const [action, setAction] = useState<"actualiser" | "tester" | null>(null);
  const [message, setMessage] = useState<{ ton: "ok" | "danger"; texte: string; avertissements?: string[] } | null>(null);
  const [etapes, setEtapes] = useState<EtapeDiagnostic[] | null>(null);

  if (!modifiable) return <p className="text-sm text-ink-3">Le droit « Modifier » du Marketing est nécessaire pour actualiser ou tester la connexion.</p>;

  const lancer = (quoi: "actualiser" | "tester") => {
    setAction(quoi);
    setMessage(null);
    setEtapes(null);
    demarrer(async () => {
      try {
        if (quoi === "actualiser") {
          const r = await actualiserMeta();
          setMessage(r.erreur ? { ton: "danger", texte: r.erreur } : { ton: "ok", texte: r.succes ?? "Mise à jour terminée.", avertissements: r.avertissements });
          router.refresh();
        } else {
          const r = await testerMeta();
          if (r.erreur) setMessage({ ton: "danger", texte: r.erreur });
          else setEtapes(r.etapes ?? []);
        }
      } catch {
        setMessage({ ton: "danger", texte: PANNE });
      }
    });
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={() => lancer("actualiser")} disabled={enCours} aria-busy={enCours && action === "actualiser"} className={buttonClass("primary", "md")}>
          {enCours && action === "actualiser" ? <Spinner /> : <RefreshCw className="h-4 w-4" />} Actualiser maintenant
        </button>
        <button type="button" onClick={() => lancer("tester")} disabled={enCours} aria-busy={enCours && action === "tester"} className={buttonClass("secondary", "md")}>
          {enCours && action === "tester" ? <Spinner /> : <PlugZap className="h-4 w-4" />} Tester la connexion
        </button>
      </div>
      {message ? <Notice ton={message.ton}>{message.texte}</Notice> : null}
      {message?.avertissements?.length ? (
        <ul className="list-disc space-y-1 pl-5 text-sm text-ink-2">
          {message.avertissements.map((a) => (
            <li key={a}>{a}</li>
          ))}
        </ul>
      ) : null}
      {etapes ? (
        <ol className="space-y-2" aria-label="Résultat du test de connexion">
          {etapes.map((e) => (
            <li key={e.nom} className={cn("rounded-xl border px-4 py-3 text-sm", e.ok ? "border-ok/25 bg-ok-bg" : "border-danger/25 bg-danger-bg")}>
              <p className={cn("font-medium", e.ok ? "text-ok" : "text-danger")}>
                {e.ok ? "✓" : "✗"} {e.nom}
              </p>
              <p className="mt-0.5 text-pretty text-ink-2">{e.detail}</p>
            </li>
          ))}
        </ol>
      ) : null}
    </div>
  );
}
