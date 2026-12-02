import { NextResponse, type NextRequest } from "next/server";
import { droitEstimateur, UUID } from "@/lib/estimation/acces";
import { controlerDonnees, normaliserExtraction } from "@/lib/marche/extraction";
import { etatIA, fournisseurExtraction } from "@/lib/marche/ia";
import type { CaptureIA } from "@/lib/marche/ia/fournisseur";
import { PAGES_MAX_ENVOI_IA, TAILLE_MAX_ENVOI_IA } from "@/lib/marche/fichiers";
import { preparerPourIA, verifierSource } from "@/lib/marche/sources";
import { LIBELLES_TYPE, type TypeSegment } from "@/lib/marche/schema";
import { BUCKET_MARCHE, chargerParametres } from "@/lib/marche/serveur";
import { telecharger } from "@/lib/stockage";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

/*
  Extraction des captures d'un import par le service d'IA configuré (côté serveur uniquement).
  Seuls les fichiers sources (PDF ou captures) sont envoyés, avec au plus la description du segment attendu (ville, quartier, typologie) :
  aucune donnée de propriétaire. Le résultat reste un brouillon jusqu'à la validation humaine.
*/
export async function POST(request: NextRequest) {
  const u = await droitEstimateur();
  if (!u) return NextResponse.json({ erreur: "Accès refusé." }, { status: 403 });
  let importId = "";
  try {
    importId = String(((await request.json()) as { importId?: unknown }).importId ?? "");
  } catch {
    return NextResponse.json({ erreur: "Requête illisible." }, { status: 400 });
  }
  if (!UUID.test(importId)) return NextResponse.json({ erreur: "Import introuvable." }, { status: 404 });

  const supabase = await createClient();
  const params = await chargerParametres(supabase);
  const etat = etatIA(params.donnees.iaActive, params.donnees.iaModele);
  const fournisseur = etat.disponible ? fournisseurExtraction(params.donnees.iaModele) : null;
  if (!fournisseur) return NextResponse.json({ erreur: etat.raison, code: "non_configure" }, { status: 503 });

  const { data: imp } = await supabase.from("marche_imports").select("id, statut, segment_id").eq("id", importId).maybeSingle();
  if (!imp) return NextResponse.json({ erreur: "Import introuvable." }, { status: 404 });
  if (imp.statut === "valide" || imp.statut === "abandonne") return NextResponse.json({ erreur: "Cet import est clos." }, { status: 409 });
  const { data: lignes } = await supabase.from("marche_captures").select("chemin, ordre").eq("import_id", importId).order("ordre");
  if (!lignes?.length) return NextResponse.json({ erreur: "Ajoutez au moins un fichier (PDF ou capture)." }, { status: 422 });

  // Segment attendu (actualisation) : description publique, jamais de donnée personnelle
  let segmentAttendu: string | undefined;
  if (imp.segment_id) {
    const { data: s } = await supabase.from("marche_segments").select("type_logement, chambres, chambres_max, marche_quartiers(ville, nom)").eq("id", imp.segment_id).maybeSingle();
    const q = s?.marche_quartiers as unknown as { ville: string; nom: string } | null;
    if (s && q) segmentAttendu = `${q.ville}, ${q.nom}, ${LIBELLES_TYPE[s.type_logement as TypeSegment]}${s.type_logement === "studio" ? "" : ` ${s.chambres}${s.chambres_max ? ` à ${s.chambres_max}` : ""} chambre(s)`}`;
  }

  const captures: CaptureIA[] = [];
  try {
    for (const [i, l] of lignes.entries()) {
      const brut = await telecharger(BUCKET_MARCHE, l.chemin);
      const v = await verifierSource(brut);
      if ("erreur" in v) return NextResponse.json({ erreur: `Fichier ${i + 1} : ${v.erreur}` }, { status: 422 });
      captures.push({ numero: i + 1, pages: v.pages, ...(await preparerPourIA(brut, v.type)) });
    }
  } catch {
    return NextResponse.json({ erreur: "Les fichiers n'ont pas pu être lus dans le stockage." }, { status: 500 });
  }
  // Limites d'une requête au service d'IA
  const poids = captures.reduce((t, c) => t + c.donnees.length, 0);
  const pages = captures.reduce((t, c) => t + c.pages, 0);
  if (poids > TAILLE_MAX_ENVOI_IA) return NextResponse.json({ erreur: "Fichiers trop lourds pour une seule lecture (24 Mo au total) : retirez-en ou créez deux imports." }, { status: 413 });
  if (pages > PAGES_MAX_ENVOI_IA) return NextResponse.json({ erreur: `Trop de pages pour une seule lecture (${pages}, ${PAGES_MAX_ENVOI_IA} au maximum).` }, { status: 413 });

  const resultat = await fournisseur.extraire(captures, { segmentAttendu });
  if (!resultat.ok) {
    // Le détail technique du service (jamais de secret) est réservé aux administrateurs : il permet de comprendre un refus
    const detail = u.admin ? resultat.detail : undefined;
    await supabase.from("marche_imports").update({ erreur: `${resultat.erreur}${detail ? ` [${detail}]` : ""}`.slice(0, 600), modele: fournisseur.modele }).eq("id", importId);
    return NextResponse.json({ erreur: resultat.erreur, code: resultat.code, detail }, { status: resultat.code === "limite" ? 429 : 502 });
  }

  const donnees = normaliserExtraction(resultat.extraction, captures.length);
  if (resultat.repli) donnees.avertissements.unshift(`Lecture faite par le modèle de repli (${resultat.modele}) : vérifiez chaque valeur avec attention.`);
  const { error } = await supabase
    .from("marche_imports")
    .update({ extraction: resultat.extraction, donnees, statut: "extrait", modele: resultat.modele.slice(0, 80), erreur: "" })
    .eq("id", importId)
    .neq("statut", "valide");
  if (error) return NextResponse.json({ erreur: "Le résultat n'a pas pu être enregistré." }, { status: 500 });
  return NextResponse.json({ donnees, incoherences: controlerDonnees(donnees), modele: resultat.modele, repli: resultat.repli });
}
