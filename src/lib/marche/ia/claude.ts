import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { SchemaExtractionIA } from "../extraction";
import { CONSIGNES_SYSTEME, consigneUtilisateur } from "./consignes";
import type { FournisseurExtraction } from "./fournisseur";

/*
  Adaptateur Claude (Anthropic). La clé ANTHROPIC_API_KEY reste côté serveur.
  - Sortie structurée validée par le SDK contre SchemaExtractionIA (puis re-contrôlée par l'application).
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
        contenu.push({ type: "text", text: consigneUtilisateur(captures.length, contexte) });

        const signal = AbortSignal.timeout(DELAI_GLOBAL_MS);
        const lancer = (avecRepli: boolean) =>
          client.beta.messages
            .stream(
              {
                model: modele,
                max_tokens: 32000,
                ...(avecRepli ? { betas: [BETA_REPLI], fallbacks: "default" as const } : {}),
                thinking: { type: "adaptive" },
                output_config: { effort: "medium", format: betaZodOutputFormat(SchemaExtractionIA) },
                system: CONSIGNES_SYSTEME,
                messages: [{ role: "user", content: contenu }],
              },
              { signal },
            )
            .finalMessage();

        let repliIndisponible = false;
        let message;
        try {
          message = await lancer(true);
        } catch (e) {
          if (!(e instanceof Anthropic.BadRequestError) || !MOTIF_REPLI_REFUSE.test(e.message)) throw e;
          console.warn("[estimateur] Option de repli refusée par le service, lecture sans repli :", court(e.message));
          repliIndisponible = true;
          message = await lancer(false);
        }

        if (message.stop_reason === "refusal") return { ok: false, code: "refus", erreur: "Le service d'IA a refusé de traiter ces fichiers. Saisissez les données à la main." };
        if (message.stop_reason === "max_tokens") return { ok: false, code: "trop_long", erreur: "Réponse incomplète (trop de contenu). Envoyez moins de fichiers à la fois." };
        if (!message.parsed_output) return { ok: false, code: "format", erreur: "La réponse de l'IA n'a pas le format attendu. Relancez ou saisissez à la main." };
        const repli = (message.usage.iterations ?? []).some((e) => e.type === "fallback_message");
        return { ok: true, extraction: message.parsed_output, modele: message.model, repli, repliIndisponible };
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
        // Réponse coupée en cours de route ou hors format : le SDK échoue en la décodant, avant tout contrôle de fin de réponse
        if (e instanceof Error && /structured output/i.test(e.message)) return { ok: false, code: "format", erreur: "La réponse de l'IA est incomplète ou n'a pas le format attendu (souvent un document trop long). Réessayez avec moins de pages, ou saisissez les valeurs à la main.", detail };
        if (e instanceof Anthropic.NotFoundError) return { ok: false, code: "autre", erreur: "Le modèle d'IA choisi n'existe pas ou n'est pas accessible avec cette clé. Vérifiez « Modèle d'IA » dans les paramètres.", detail };
        console.error("[estimateur] Échec de l'extraction :", detail);
        return { ok: false, code: "autre", erreur: "L'extraction a échoué. Réessayez ou saisissez les données à la main.", detail };
      }
    },
  };
}
