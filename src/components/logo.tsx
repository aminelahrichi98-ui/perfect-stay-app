import { cn } from "@/lib/cn";

/** Le « P » en chevrons de Perfect Stay, redessiné en vectoriel (net à toutes les tailles). */
function MarkActuel({ className }: { className?: string }) {
  return (
    <svg
      viewBox="150 158 840 756"
      fill="currentColor"
      aria-hidden="true"
      className={cn("logo-actuel shrink-0", className)}
    >
      <path d="M330 215 360 268 212 537H152Z" />
      <path d="M390 321 420 374 331 537H271Z" />
      <path d="M451 427 481 480 449 537H389Z" />
      <path d="M360 160H420L628 537V912H570V537Z" />
      <path d="M480 160H540L748 537V912H689V537Z" />
      <path d="M598 160H658L866 537V755L810 855 808 537Z" />
      <path d="M717 160H777L986 537 928 642 926 537Z" />
    </svg>
  );
}

/* Esquisses des deux directions à essayer : cèdre (chevrons empilés) et soleil sur la crête de l'Atlas */
function MarkCedre({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 48 48" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={cn("logo-cedre shrink-0", className)}>
      <path d="M12 17 24 6l12 11" />
      <path d="M8 28 24 13l16 15" />
      <path d="M5 39 24 21l19 18" />
      <path d="M24 39v7" />
    </svg>
  );
}
function MarkAtlas({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 48 48" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={cn("logo-atlas shrink-0", className)}>
      <circle cx="32" cy="14" r="6" />
      <path d="M4 41 18 21l9 13 7-8 10 15Z" />
    </svg>
  );
}

/** Monogramme seul : selon la marque en essai, le « P » actuel, le cèdre ou le soleil de l'Atlas. */
export function LogoMark({ className }: { className?: string }) {
  return (
    <>
      <MarkActuel className={className} />
      <MarkCedre className={className} />
      <MarkAtlas className={className} />
    </>
  );
}

export function Logo({ className, markClassName }: { className?: string; markClassName?: string }) {
  const sous = (
    <span className="mt-1 block text-[0.62rem] font-medium uppercase tracking-[0.22em] opacity-60">Conciergerie</span>
  );
  return (
    <span className={cn("inline-flex items-center", className)}>
      <span className="logo-actuel inline-flex items-center gap-3">
        <MarkActuel className={cn("h-8 w-auto", markClassName)} />
        <span className="font-display text-lg font-semibold leading-none tracking-tight">
          Perfect Stay
          {sous}
        </span>
      </span>
      <span className="logo-cedre items-center gap-3">
        <MarkCedre className={cn("h-8 w-auto", markClassName)} />
        <span className="font-display text-xl font-semibold leading-none tracking-tight">
          Maison Cèdre
          {sous}
        </span>
      </span>
      <span className="logo-atlas items-center gap-3">
        <MarkAtlas className={cn("h-8 w-auto", markClassName)} />
        <span className="font-display text-xl font-medium leading-none tracking-tight">
          Maison Atlas
          {sous}
        </span>
      </span>
    </span>
  );
}
