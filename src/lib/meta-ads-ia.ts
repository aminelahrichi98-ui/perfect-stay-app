import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { CONSIGNE_ANALYSE, lireAnalyse, promptAnalyse, type AnalyseClaude, type RapportMatin } from "./meta-ads";

/*
  Commentaire de Claude sur le rapport du matin. Claude reçoit les chiffres déjà calculés par l'application (jamais
  les données brutes de Meta, jamais d'adresse d'image ni d'identifiant) et ne peut rien modifier : il rédige un
  résumé, des points forts, des points de vigilance et des suggestions. Si le service est indisponible, le rapport
  s'affiche quand même, avec ses chiffres.
  Modèle : « claude-sonnet-5-5 » par défaut (économique : de l'ordre du centime par rapport) ; modifiable avec la
  variable MARKETING_IA_MODELE. La clé ANTHROPIC_API_KEY est la même que pour l'Estimateur.
*/
export const MODELE_ANALYSE_DEFAUT = "claude-sonnet-5-5";
const DELAI_MS = 40_000;

export type ResultatAnalyse = { ok: true; analyse: AnalyseClaude; modele: string } | { ok: false; erreur: string };

const court = (t: string, max = 220) => t.replace(/\s+/g, " ").trim().slice(0, max);

export async function analyserRapport(rapport: RapportMatin): Promise<ResultatAnalyse> {
  const cle = process.env.ANTHROPIC_API_KEY?.trim();
  if (!cle) return { ok: false, erreur: "La clé ANTHROPIC_API_KEY n'est pas configurée : le commentaire de Claude est désactivé (les chiffres restent affichés)." };
  const modele = process.env.MARKETING_IA_MODELE?.trim() || MODELE_ANALYSE_DEFAUT;
  const client = new Anthropic({ apiKey: cle, maxRetries: 1, timeout: DELAI_MS });
  try {
    const message = await client.messages.create(
      { model: modele, max_tokens: 6000, system: CONSIGNE_ANALYSE, messages: [{ role: "user", content: promptAnalyse(rapport) }], output_config: { effort: "low" } },
      { signal: AbortSignal.timeout(DELAI_MS) },
    );
    if (message.stop_reason === "refusal") return { ok: false, erreur: "Le service d'IA a refusé de commenter ce rapport." };
    if (message.stop_reason === "max_tokens") return { ok: false, erreur: "La réponse de l'IA a été coupée avant la fin." };
    const texte = message.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("\n");
    const lu = lireAnalyse(texte);
    return lu.ok ? { ok: true, analyse: lu.analyse, modele } : { ok: false, erreur: lu.erreur };
  } catch (e) {
    if (e instanceof Anthropic.APIError) {
      if (e.status === 401) return { ok: false, erreur: "La clé ANTHROPIC_API_KEY est refusée par le service d'IA." };
      if (e.status === 404) return { ok: false, erreur: `Modèle d'IA inconnu (« ${modele} ») : vérifiez la variable MARKETING_IA_MODELE.` };
      if (e.status === 429 || /credit|balance/i.test(e.message)) return { ok: false, erreur: "Crédit d'IA épuisé ou limite de demandes atteinte sur le compte Anthropic." };
      return { ok: false, erreur: `Le service d'IA a répondu par une erreur (${e.status ?? "?"}) : ${court(e.message)}` };
    }
    return { ok: false, erreur: e instanceof Error && e.name === "TimeoutError" ? "Le service d'IA a mis trop de temps à répondre." : "Le service d'IA n'a pas pu être joint." };
  }
}
