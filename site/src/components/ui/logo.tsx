import { cn } from "@/lib/cn";

/** Le « P » en chevrons de Perfect Stay (même tracé que l'application de gestion). */
export function Monogramme({ className }: { className?: string }) {
  return (
    <svg viewBox="150 158 840 756" fill="currentColor" aria-hidden="true" className={cn("shrink-0", className)}>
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
function MarqueCedre({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 48 48" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={cn("shrink-0", className)}>
      <path d="M12 17 24 6l12 11" />
      <path d="M8 28 24 13l16 15" />
      <path d="M5 39 24 21l19 18" />
      <path d="M24 39v7" />
    </svg>
  );
}
function MarqueAtlas({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 48 48" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={cn("shrink-0", className)}>
      <circle cx="32" cy="14" r="6" />
      <path d="M4 41 18 21l9 13 7-8 10 15Z" />
    </svg>
  );
}

/** `blanc` : monogramme et nom entièrement blancs (au-dessus de l'image d'accueil). */
export function Logo({ className, blanc = false }: { className?: string; blanc?: boolean }) {
  const teinte = blanc ? "text-white" : "text-or";
  return (
    <span className={cn("inline-flex items-center", blanc && "text-white", className)}>
      <span className="logo-actuel inline-flex items-center gap-2.5">
        <Monogramme className={cn("h-7 w-auto", teinte)} />
        <span className="titre text-[1.45rem] leading-none tracking-tight whitespace-nowrap">Perfect Stay</span>
      </span>
      <span className="logo-cedre items-center gap-2.5">
        <MarqueCedre className={cn("h-8 w-auto", teinte)} />
        <span className="titre text-[1.55rem] leading-none tracking-tight whitespace-nowrap">Maison Cèdre</span>
      </span>
      <span className="logo-atlas items-center gap-2.5">
        <MarqueAtlas className={cn("h-8 w-auto", teinte)} />
        <span className="titre text-[1.5rem] leading-none tracking-tight whitespace-nowrap">Maison Atlas</span>
      </span>
    </span>
  );
}
