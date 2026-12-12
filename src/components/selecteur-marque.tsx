"use client";

/*
  Essai de marque : bascule entre l'identité actuelle et les deux directions à comparer.
  Invisible tant qu'on n'a pas ouvert l'application avec ?marque=cedre, ?marque=atlas ou ?marque=actuelle.
  Le choix est retenu dans ce navigateur (localStorage), jamais côté serveur.
*/
import { useSyncExternalStore } from "react";

const CHOIX = [
  { id: "actuelle", label: "Actuelle" },
  { id: "cedre", label: "B · Cèdre" },
  { id: "atlas", label: "C · Atlas" },
] as const;

function lireMarque(): string | null {
  const d = document.documentElement;
  return d.dataset.essai === "1" ? (d.dataset.marque ?? "actuelle") : null;
}

function appliquerMarque(id: string) {
  const d = document.documentElement;
  if (id === "actuelle") delete d.dataset.marque;
  else d.dataset.marque = id;
  try {
    localStorage.setItem("ps_marque", id);
  } catch {}
  window.dispatchEvent(new Event("ps-marque"));
}

function suivre(rappel: () => void) {
  window.addEventListener("ps-marque", rappel);
  return () => window.removeEventListener("ps-marque", rappel);
}

export function SelecteurMarque() {
  const actif = useSyncExternalStore(suivre, lireMarque, () => null);

  if (!actif) return null;

  return (
    <div
      role="group"
      aria-label="Essai de marque"
      className="fixed bottom-4 left-4 z-[100] flex items-center gap-1 rounded-full border border-[#8884] bg-[#111315] p-1 text-[0.78rem] font-medium text-[#f5f2ec] shadow-lg"
    >
      {CHOIX.map((c) => (
        <button
          key={c.id}
          type="button"
          onClick={() => appliquerMarque(c.id)}
          aria-pressed={actif === c.id}
          className={`rounded-full px-3 py-1.5 transition-colors ${actif === c.id ? "bg-[#f5f2ec] text-[#111315]" : "hover:bg-white/10"}`}
        >
          {c.label}
        </button>
      ))}
    </div>
  );
}
