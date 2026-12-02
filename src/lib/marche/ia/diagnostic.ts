/*
  Diagnostic de la configuration de la lecture automatique : ce que LE SERVEUR voit réellement.
  Aucune valeur secrète n'est jamais renvoyée : seulement l'état (absente, vide, présente), la longueur et
  si le début ressemble à une clé Anthropic. Fonctions pures (l'environnement est passé en paramètre).
*/

export type Env = Record<string, string | undefined>;

export const FOURNISSEURS_CONNUS = ["claude"] as const;
const NOM_CLE = "ANTHROPIC_API_KEY";

/** Distance d'édition (nombre de lettres à changer) : repère « ANTROPIC_API_KEY », « ANTHROPIC_APIKEY »… */
function distance(a: string, b: string): number {
  let ligne = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const suite = [i];
    for (let j = 1; j <= b.length; j++) suite.push(Math.min(ligne[j] + 1, suite[j - 1] + 1, ligne[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)));
    ligne = suite;
  }
  return ligne[b.length];
}

function ressembleALaCle(nom: string): boolean {
  const n = nom.toLowerCase().replace(/[^a-z]/g, "");
  return n.includes("anthropic") || n.includes("claude") || distance(n, "anthropicapikey") <= 4;
}

export type DiagnosticIA = {
  fournisseur: { valeur: string; defaut: boolean; reconnu: boolean };
  cle: { etat: "absente" | "vide" | "presente"; longueur: number; formatReconnu: boolean; guillemets: boolean };
  /** Noms (jamais les valeurs) de variables qui ressemblent à la clé mais n'ont pas exactement le bon nom */
  variablesProches: string[];
  hebergement: { environnement: "production" | "preview" | "development" | "hors Vercel"; projetUrl: string | null; deploiementUrl: string | null; commit: string | null };
};

export function nettoyerCle(brut: string | undefined): string {
  // Une clé collée entre guillemets (« "sk-ant-…" ») est acceptée telle quelle une fois les guillemets retirés
  return (brut ?? "").trim().replace(/^["'`]+|["'`]+$/g, "").trim();
}

export function fournisseurChoisi(env: Env): { valeur: string; defaut: boolean } {
  // Variable absente OU vide : valeur par défaut (« ?? » ne couvre pas la valeur vide)
  const brut = (env.ESTIMATEUR_IA_FOURNISSEUR ?? "").trim().toLowerCase();
  return brut ? { valeur: brut, defaut: false } : { valeur: "claude", defaut: true };
}

export function diagnostiquer(env: Env): DiagnosticIA {
  const f = fournisseurChoisi(env);
  const brute = env[NOM_CLE];
  const nette = nettoyerCle(brute);
  const etat = brute === undefined ? "absente" : nette ? "presente" : "vide";
  const vercel = env.VERCEL_ENV;
  return {
    fournisseur: { ...f, reconnu: (FOURNISSEURS_CONNUS as readonly string[]).includes(f.valeur) },
    cle: { etat, longueur: nette.length, formatReconnu: nette.startsWith("sk-ant-"), guillemets: Boolean(brute) && nette !== (brute ?? "").trim() },
    variablesProches: Object.keys(env)
      .filter((k) => k !== NOM_CLE && k !== "ANTHROPIC_BASE_URL" && ressembleALaCle(k))
      .sort(),
    hebergement: {
      environnement: vercel === "production" || vercel === "preview" || vercel === "development" ? vercel : "hors Vercel",
      projetUrl: env.VERCEL_PROJECT_PRODUCTION_URL ?? null,
      deploiementUrl: env.VERCEL_URL ?? null,
      commit: env.VERCEL_GIT_COMMIT_SHA ? env.VERCEL_GIT_COMMIT_SHA.slice(0, 7) : null,
    },
  };
}

/** Pourquoi la lecture automatique n'est pas disponible (chaîne vide si elle l'est), en français simple. */
export function raisonIndisponible(d: DiagnosticIA, iaActive: boolean): string {
  if (!iaActive) return "L'extraction automatique est désactivée dans les paramètres de l'estimateur.";
  if (!d.fournisseur.reconnu) {
    return `Le fournisseur d'IA « ${d.fournisseur.valeur} » (variable ESTIMATEUR_IA_FOURNISSEUR) n'existe pas : laissez-la vide ou mettez « claude ». La saisie manuelle reste possible.`;
  }
  if (d.cle.etat === "presente") return "";
  const proches = d.variablesProches.length ? ` Variable(s) au nom proche trouvée(s) : ${d.variablesProches.join(", ")}. Le nom doit être exactement ${NOM_CLE}.` : "";
  if (d.cle.etat === "vide") return `La variable ${NOM_CLE} existe sur ce serveur mais elle est vide : recollez la clé dans Vercel, puis refaites un déploiement.${proches}`;
  if (d.hebergement.environnement === "preview") {
    return `Vous êtes sur une version d'aperçu (preview) : la clé n'y est pas, elle est réservée à l'environnement Production. Ouvrez l'adresse du site de production.${proches}`;
  }
  return `Ce serveur ne voit pas la variable ${NOM_CLE}. Dans Vercel, vérifiez qu'elle est dans CE projet, cochée pour Production, puis refaites un déploiement (Deployments, menu ⋯, Redeploy) : une variable n'est lue que par les déploiements créés après son ajout.${proches} La saisie manuelle reste possible.`;
}
