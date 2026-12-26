import { FileBarChart, MessageSquareQuote, ScrollText } from "lucide-react";
import Image from "next/image";
import { Revele } from "@/components/ui/revele";
import { Surtitre } from "@/components/ui/surtitre";
import { LOGEMENTS_GERES, PREUVES } from "@/lib/content";

/*
  Emplacements réservés aux preuves RÉELLES (témoignages vérifiés, photos de logements gérés,
  études de cas, rapports anonymisés). Rien n'est inventé : chaque carte indique ce qu'elle attend.
*/
const EMPLACEMENTS = [
  { icone: MessageSquareQuote, titre: "Témoignages vérifiés", attendu: "Citations de propriétaires, avec leur accord écrit." },
  { icone: ScrollText, titre: "Études de cas", attendu: "Avant / après d'un bien, chiffres validés par le propriétaire." },
  { icone: FileBarChart, titre: "Exemple de rapport", attendu: "Rapport mensuel anonymisé issu de notre application." },
];

export function Preuves() {
  return (
    <section aria-labelledby="titre-preuves" className="zone-contraste bg-papier-2 py-20 text-charbon md:py-24">
      <div className="mx-auto max-w-[88rem] px-5 md:px-10">
        <Revele className="max-w-2xl">
          <Surtitre className="text-or-fonce">Preuves</Surtitre>
          <h2 id="titre-preuves" className="titre mt-5 text-[2.2rem] md:text-[3rem]">
            {PREUVES.titre}
          </h2>
          <p className="mt-4 text-[1rem] leading-relaxed text-gris-fonce">{PREUVES.texte}</p>
        </Revele>
        {LOGEMENTS_GERES.map((l) => (
          <Revele key={l.nom} className="mt-10">
            <figure>
              <div className="grid gap-3 md:grid-cols-4 md:grid-rows-2">
                {l.photos.map((p, i) => (
                  <div key={p.src} className={i === 0 ? "relative aspect-[3/2] overflow-hidden rounded-[1.5rem] md:col-span-2 md:row-span-2 md:aspect-auto" : i === l.photos.length - 1 && (l.photos.length - 1) % 2 === 1 ? "relative aspect-[3/2] overflow-hidden rounded-[1.25rem] md:col-span-2 md:aspect-auto" : "relative aspect-[3/2] overflow-hidden rounded-[1.25rem]"}>
                    <Image src={p.src} alt={p.alt} fill sizes={i === 0 ? "(min-width: 768px) 50vw, 100vw" : "(min-width: 768px) 25vw, 100vw"} className="object-cover" />
                    <span className="absolute bottom-3 left-3 rounded-full bg-charbon/70 px-3 py-1 text-[0.72rem] font-medium text-papier backdrop-blur-sm">{p.legende}</span>
                  </div>
                ))}
              </div>
              <figcaption className="mt-5 flex flex-wrap items-baseline justify-between gap-x-8 gap-y-2">
                <p>
                  <span className="titre text-[1.6rem]">{l.nom}</span>
                  <span className="ml-3 text-[0.9rem] text-gris-fonce">
                    {l.quartier}, {l.ville}
                  </span>
                </p>
                <p className="text-[0.9rem] text-gris-fonce">
                  Loyer moyen <span className="num titre ml-1 text-[1.6rem] text-charbon">{l.loyerMoyen.toLocaleString("fr-FR")} MAD</span>
                  <span className="ml-1">/ mois</span>
                </p>
              </figcaption>
            </figure>
          </Revele>
        ))}
        <ul className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {EMPLACEMENTS.map((e, i) => {
            const Icone = e.icone;
            return (
              <li key={e.titre}>
                <Revele delai={i * 100} className="h-full rounded-[1.5rem] border border-dashed border-charbon/20 p-6">
                  <Icone className="h-6 w-6 text-or-fonce" />
                  <h3 className="mt-5 font-semibold">{e.titre}</h3>
                  <p className="mt-1.5 text-[0.88rem] leading-relaxed text-gris-fonce">{e.attendu}</p>
                  <p className="mt-5 inline-block rounded-full bg-charbon/[0.06] px-3 py-1 text-[0.7rem] tracking-wide text-gris-fonce uppercase">Emplacement à compléter</p>
                </Revele>
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}
