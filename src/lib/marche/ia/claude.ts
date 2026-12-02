import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { CONSIGNES_SYSTEME, consigneFormat, consigneReparation, consigneUtilisateur } from "./consignes";
import type { FournisseurExtraction } from "./fournisseur";
import { lireReponse } from "./format-json";

/*
  Adaptateur Claude (Anthropic). La clé ANTHROPIC_API_KEY reste côté serveur.
  - Réponse demandée en JSON simple, puis vérifiée par l'application (format-json.ts) : on n'utilise PAS la « sortie
    structurée » du service, dont la limite de complexité refuse ce formulaire (« compiled grammar is too large »).
    Les champs oubliés sont complétés par des valeurs vides ; une réponse non conforme donne lieu à UNE demande de
    correction (la structure seulement : le document n'est pas renvoyé, donc peu coûteuse).
  - Repli côté serveur activé (« fallbacks: default ») : si le modèle principal décline la requête,
    l'API la relance sur le modèle de repli recommandé, dans le même appel. Si le service refuse cette
    option (compte ou version non compatibles), la lecture est refaite une fois sans elle.
  - Diffusion en flux pour éviter les délais d'attente sur les longues réponses.
  - Délai global de 4 min 30 s : la route serveur peut durer 5 min au plus, l'erreur doit arriver proprement avant.
*/
const DELAI_GLOBAL_MS = 270_000;
const BETA_REPLI = "server-side-fallback-2026-07-01";
const MOTIF_REPLI_REFUSE = /fallback|anthropic-beta/i;

const court = (t: string, max = 300) => t.replace(/\s+/g, " ").trim().slice(0, max);

export function fournisseurClaude(cle: string, modele: string): FournisseurExtraction {
  const client = new Anthropic({ apiKey: cle, maxRetries: 1, timeout: DELAI_GLOBAL_MS });
  return {
    nom: "Claude (Anthropic)",
    modele,
    async extraire(captures, contexte = {}) {
      try {
        const contenu: Anthropic.Beta.BetaContentBlockParam[] = captures.flatMap((c): Anthropic.Beta.BetaContentBlockParam[] =>
          c.type === "application/pdf"
            ? [
                { type: "text", text: `Source ${c.numero} (rapport PDF, ${c.pages} page${c.pages > 1 ? "s" : ""}) :` },
                { type: "document", source: { type: "base64", media_type: "application/pdf", data: c.donnees.toString("base64") } },
              ]
            : [
                { type: "text", text: `Source ${c.numero} (capture d'écran) :` },
                { type: "image", source: { type: "base64", media_type: c.type, data: c.donnees.toString("base64") } },
              ],
        );
        contenu.push({ type: "text", text: `${consigneUtilisateur(captures.length, contexte)}\n\n${consigneFormat()}` });

        const signal = AbortSignal.timeout(DELAI_GLOBAL_MS);
        let repliPossible = true;
        let repliIndisponible = false;
        const appel = async (messages: Anthropic.Beta.BetaMessageParam[], effort: "medium" | "low") => {
          const lancer = (avecRepli: boolean) =>
            client.beta.messages
              .stream(
                {
                  model: modele,
                  max_tokens: 32000,
                  ...(avecRepli ? { betas: [BETA_REPLI], fallbacks: "default" as const } : {}),
                  thinking: { type: "adaptive" },
                  output_config: { effort },
                  system: CONSIGNES_SYSTEME,
                  messages,
                },
                { signal },
              )
              .finalMessage();
          if (repliPossible) {
            try {
              return await lancer(true);
            } catch (e) {
              if (!(e instanceof Anthropic.BadRequestError) || !MOTIF_REPLI_REFUSE.test(e.message)) throw e;
              console.warn("[estimateur] Option de repli refusée par le service, lecture sans repli :", court(e.message));
              repliPossible = false;
              repliIndisponible = true;
            }
          }
          return lancer(false);
        };
        const texteDe = (m: Anthropic.Beta.BetaMessage) => m.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("\n");

        const message = await appel([{ role: "user", content: contenu }], "medium");
        const repli = (message.usage.iterations ?? []).some((e) => e.type === "fallback_message");
        if (message.stop_reason === "refusal") return { ok: false, code: "refus", erreur: "Le service d'IA a refusé de traiter ces fichiers. Saisissez les données à la main." };
        if (message.stop_reason === "max_tokens") return { ok: false, code: "trop_long", erreur: "Réponse incomplète (trop de contenu). Envoyez moins de fichiers à la fois." };

        const reponse = texteDe(message);
        let lecture = lireReponse(reponse);
        let modeleServi = message.model;
        if (!lecture.ok) {
          // Une seule demande de correction, sur la structure seulement (le document n'est pas renvoyé)
          console.warn("[estimateur] Réponse non conforme, demande de correction :", court(lecture.erreurs));
          const corrige = await appel([{ role: "user", content: [{ type: "text", text: consigneReparation(reponse, lecture.erreurs) }] }], "low");
          if (corrige.stop_reason !== "refusal" && corrige.stop_reason !== "max_tokens") {
            lecture = lireReponse(texteDe(corrige));
            modeleServi = corrige.model;
          }
        }
        if (!lecture.ok) {
          return { ok: false, code: "format", erreur: "La réponse de l'IA n'a pas pu être lue (format incorrect, même après correction). Relancez la lecture ou saisissez les valeurs à la main.", detail: court(lecture.erreurs) };
        }
        return { ok: true, extraction: lecture.extraction, modele: modeleServi, repli, repliIndisponible };
      } catch (e) {
        const detail = e instanceof Error ? court(e.message) : undefined;
        if (e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError) return { ok: false, code: "cle_invalide", erreur: "La clé du service d'IA est refusée. Vérifiez ANTHROPIC_API_KEY dans Vercel.", detail };
        if (e instanceof Anthropic.PaymentRequiredError) return { ok: false, code: "credit", erreur: "Le crédit du compte Anthropic est épuisé : rechargez-le sur console.anthropic.com (Plans & billing).", detail };
        if (e instanceof Anthropic.RateLimitError) return { ok: false, code: "limite", erreur: "Limite d'utilisation du service d'IA atteinte. Réessayez dans quelques minutes.", detail };
        if (e instanceof Anthropic.APIUserAbortError || e instanceof Anthropic.APIConnectionTimeoutError) return { ok: false, code: "delai", erreur: "La lecture a pris trop de temps (plus de 4 minutes). Réessayez, ou utilisez un PDF plus court, ou saisissez à la main.", detail };
        if (e instanceof Anthropic.InternalServerError) return { ok: false, code: "surcharge", erreur: "Le service d'IA est momentanément indisponible. Réessayez.", detail };
        if (e instanceof Anthropic.APIConnectionError) return { ok: false, code: "reseau", erreur: "Le service d'IA ne répond pas. Réessayez.", detail };
        if (e instanceof Anthropic.BadRequestError) {
          console.error("[estimateur] Requête d'extraction refusée :", detail);
          // Un crédit épuisé est signalé par le service comme une requête invalide
          if (/credit balance|billing/i.test(e.message)) return { ok: false, code: "credit", erreur: "Le crédit du compte Anthropic est épuisé : rechargez-le sur console.anthropic.com (Plans & billing).", detail };
          return { ok: false, code: "format", erreur: "Le service d'IA n'a pas accepté ces fichiers (format, taille ou nombre de pages). Essayez avec moins de fichiers ou un PDF plus court.", detail };
        }
        if (e instanceof Anthropic.NotFoundError) return { ok: false, code: "autre", erreur: "Le modèle d'IA choisi n'existe pas ou n'est pas accessible avec cette clé. Vérifiez « Modèle d'IA » dans les paramètres.", detail };
        console.error("[estimateur] Échec de l'extraction :", detail);
        return { ok: false, code: "autre", erreur: "L'extraction a échoué. Réessayez ou saisissez les données à la main.", detail };
      }
    },
  };
}
