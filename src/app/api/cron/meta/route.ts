import { NextResponse, type NextRequest } from "next/server";
import { autoriserCron } from "@/lib/cron-auth";
import { synchroniser } from "@/lib/meta-ads-serveur";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Chaque matin : lit Meta Ads (lecture seule), met à jour les performances et prépare le rapport du matin. */
async function executer(request: NextRequest) {
  const etat = autoriserCron(request);
  if (etat === "non-configure") return NextResponse.json({ erreur: "CRON_SECRET n'est pas configuré (24 caractères minimum)." }, { status: 503 });
  if (etat === "refuse") return NextResponse.json({ erreur: "Non autorisé." }, { status: 401 });
  const r = await synchroniser({ declencheur: "cron" });
  return NextResponse.json(r, { status: r.ok ? 200 : 500 });
}

export const GET = executer;
export const POST = executer;
