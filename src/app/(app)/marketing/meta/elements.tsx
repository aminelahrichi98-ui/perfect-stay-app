import { ImageOff, Lightbulb, TriangleAlert, Sparkles } from "lucide-react";
import Link from "next/link";
import { Badge, Card } from "@/components/ui";
import { cn } from "@/lib/cn";
import { formatDevise, formatEntier, formatPourcent, RECOMMANDATIONS } from "@/lib/creative";
import { evolution, type Alerte, type AnalyseClaude, type TopAnnonce } from "@/lib/meta-ads";

/* Éléments d'affichage communs au « Rapport du matin » (page Marketing) et à l'onglet Meta Ads. */

export function Vignette({ url, className }: { url: string; className?: string }) {
  return url ? (
    // eslint-disable-next-line @next/next/no-img-element -- images hébergées par Meta, adresses renouvelées à chaque mise à jour
    <img src={url} alt="" loading="lazy" referrerPolicy="no-referrer" className={cn("h-16 w-16 shrink-0 rounded-lg bg-sunken object-cover", className)} />
  ) : (
    <span className={cn("grid h-16 w-16 shrink-0 place-items-center rounded-lg bg-sunken text-ink-3", className)} title="Pas d'image">
      <ImageOff className="h-5 w-5" aria-hidden="true" />
    </span>
  );
}

export function Kpi({ titre, valeur, note }: { titre: string; valeur: string; note?: React.ReactNode }) {
  return (
    <Card className="h-full p-4">
      <p className="text-sm text-ink-2">{titre}</p>
      <p className="num mt-1 font-display text-2xl leading-tight font-semibold tracking-tight">{valeur}</p>
      {note ? <p className="mt-1 text-[0.78rem] text-ink-3 text-pretty">{note}</p> : null}
    </Card>
  );
}

/** « +25 % » / « −10 % » par rapport à une base ; rien si la base est nulle. */
export function Variation({ courant, avant, meilleurSiBaisse = false }: { courant: number | null; avant: number | null; meilleurSiBaisse?: boolean }) {
  const e = evolution(courant, avant);
  if (e === null || e === 0) return null;
  const bon = meilleurSiBaisse ? e < 0 : e > 0;
  return <span className={cn("num font-medium", bon ? "text-ok" : "text-danger")}>{`${e > 0 ? "+" : "−"}${Math.abs(e).toLocaleString("fr-FR")} %`}</span>;
}

const STYLES_ALERTE = {
  danger: "border-danger/25 bg-danger-bg text-danger",
  attention: "border-warn/30 bg-warn-bg text-warn",
  info: "border-line bg-sunken text-ink-2",
} as const;

export function Alertes({ alertes }: { alertes: Alerte[] }) {
  if (!alertes.length) return null;
  return (
    <ul className="space-y-2" aria-label="Alertes">
      {alertes.map((a) => (
        <li key={a.texte} className={cn("flex gap-3 rounded-xl border px-4 py-3 text-sm leading-snug", STYLES_ALERTE[a.niveau])}>
          <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span className="text-pretty">{a.texte}</span>
        </li>
      ))}
    </ul>
  );
}

export function BadgeAvis({ avis }: { avis: TopAnnonce["avis"] }) {
  if (!avis) return null;
  const r = RECOMMANDATIONS[avis];
  return <Badge ton={r.ton}>{r.label}</Badge>;
}

export function CarteAnnonce({ a, devise }: { a: TopAnnonce; devise: string }) {
  return (
    <Card className="flex h-full gap-3 p-3">
      <Vignette url={a.miniature} />
      <div className="min-w-0 flex-1">
        <p className="truncate font-medium" title={a.nom}>
          {a.nom}
        </p>
        {a.campagne ? (
          <p className="truncate text-sm text-ink-3" title={a.campagne}>
            {a.campagne}
          </p>
        ) : null}
        <p className="num mt-1 text-sm">
          <strong>{formatEntier(a.ind.leads)}</strong> lead{a.ind.leads > 1 ? "s" : ""} · CPL <strong>{a.ind.cpl === null ? "—" : formatDevise(a.ind.cpl, devise)}</strong>
        </p>
        <p className="num text-[0.8rem] text-ink-3">
          dépensé {formatDevise(a.ind.depenses, devise)} · CTR {formatPourcent(a.ind.ctr)}
        </p>
        <p className="mt-1.5 flex flex-wrap gap-1.5">
          <BadgeAvis avis={a.avis} />
          {a.provisoire && a.ind.leads > 0 ? <Badge>indicatif</Badge> : null}
        </p>
      </div>
    </Card>
  );
}

/** Le commentaire de Claude, ou la raison de son absence. */
export function CommentaireClaude({ analyse, modele, erreur, voirErreur }: { analyse: AnalyseClaude | null; modele: string; erreur: string; voirErreur: boolean }) {
  if (!analyse) {
    return (
      <Card className="p-4 text-sm text-ink-3">
        <p className="flex items-center gap-2 font-medium text-ink-2">
          <Sparkles className="h-4 w-4" aria-hidden="true" /> Commentaire de Claude indisponible pour ce rapport.
        </p>
        {voirErreur && erreur ? <p className="mt-1.5 text-pretty">{erreur}</p> : null}
      </Card>
    );
  }
  const colonnes = [
    { titre: "À retenir", items: analyse.pointsForts },
    { titre: "À surveiller", items: analyse.aSurveiller },
    { titre: "Suggestions à valider", items: analyse.actions },
  ].filter((c) => c.items.length);
  return (
    <Card className="p-4 md:p-5">
      <h3 className="flex items-center gap-2 font-display text-lg font-semibold tracking-tight">
        <Sparkles className="h-5 w-5 text-wine-600" aria-hidden="true" /> Ce qu&apos;en dit Claude
      </h3>
      <p className="mt-2 text-pretty">{analyse.resume}</p>
      {colonnes.length ? (
        <div className={cn("mt-4 grid gap-4", colonnes.length === 3 ? "md:grid-cols-3" : colonnes.length === 2 ? "md:grid-cols-2" : "")}>
          {colonnes.map((c) => (
            <div key={c.titre}>
              <h4 className="flex items-center gap-1.5 text-sm font-semibold text-ink-2">
                {c.titre === "Suggestions à valider" ? <Lightbulb className="h-4 w-4" aria-hidden="true" /> : null}
                {c.titre}
              </h4>
              <ul className="mt-1.5 list-disc space-y-1 pl-5 text-sm text-pretty marker:text-ink-3">
                {c.items.map((t) => (
                  <li key={t}>{t}</li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      ) : null}
      <p className="mt-4 text-[0.78rem] text-ink-3 text-pretty">
        Commentaire rédigé par l&apos;IA ({modele || "Claude"}) à partir des chiffres calculés par l&apos;application. Ce sont des suggestions : rien n&apos;est modifié dans Meta.
      </p>
    </Card>
  );
}

export function LienMeta({ children }: { children: React.ReactNode }) {
  return (
    <Link href="/marketing/meta" className="font-medium text-wine-700 underline-offset-4 hover:underline">
      {children}
    </Link>
  );
}
