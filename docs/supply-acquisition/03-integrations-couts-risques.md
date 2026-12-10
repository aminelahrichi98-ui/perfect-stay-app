# Supply Acquisition — 03 · Intégrations, conformité, coûts, risques

Date : 10/12/2026 · Phase 0 · Statut : proposition.

**Lecture des marques de fiabilité** (chaque fait externe en porte une) :
✅ vu dans une source officielle (via recherche) · ⚠️ source secondaire ou contradictoire, **à confirmer avant de budgéter** · ❓ non vérifié.
Les pages officielles de Meta, Kommo et Hermes n'ont pas pu être ouvertes directement depuis l'environnement de travail (réseau restreint) : les faits correspondants viennent de résultats de recherche et sont donc à reconfirmer avant la Phase concernée.

## 1. Intégrations et accès nécessaires

| Intégration | Accès / permissions à obtenir | Qui le crée | Délai probable | Coût | Phase |
|---|---|---|---|---|---|
| **Meta — réception des leads** | App Meta en mode « live », permission `leads_retrieval` (avec `pages_manage_metadata`, `pages_show_list`, `pages_read_engagement`), jeton de Page durable, Page qui installe l'application ✅. La revue d'application (App Review) et la vérification d'entreprise peuvent être exigées ⚠️. | Amine (compte Meta Business) guidé pas à pas | Quelques jours à quelques semaines ⚠️ | Gratuit | 1 (déjà en place, à mettre à jour) |
| **Meta — API Marketing (lecture)** | `ads_read` ; compte publicitaire rattaché à l'application ; version d'API courante | Amine | Jours à semaines | Gratuit | 5 |
| **Meta — API Marketing (écriture)** | `ads_management` ; niveau d'accès « Marketing API Access Tier » : le niveau de base est accordé automatiquement, le niveau supérieur demande une revue et un seuil d'appels (chiffres contradictoires : 1 500 appels sur 15 ou 30 jours) ✅/⚠️. Suffisant pour son propre compte publicitaire ✅. | Amine | Semaines | Gratuit | 6 |
| **Meta — événements de conversion vers Meta** | Permissions et règles applicables à la remontée des conversions (ex. : API de conversions) | Amine | À étudier | Gratuit | 5-6 |
| **WhatsApp Business (API officielle)** | Compte WhatsApp Business (WABA) vérifié, numéro dédié, nom d'affichage approuvé, **modèles de messages approuvés par Meta**, jeton système. Le numéro ne peut être relié qu'à **un** fournisseur d'API à la fois (sauf mode « coexistence » ⚠️). | Amine | Jours à semaines (vérification, modèles) | Messages facturés par Meta (section 4) | 1-2 |
| **Kommo** | Compte (plan à confirmer), intégration privée (clé ou OAuth), URL de webhooks, **module complémentaire « Chats API »** pour envoyer des messages dans un canal existant comme WhatsApp ✅ (consomme un quota de messages) | Amine | Immédiat (test de 2 jours) | Plan + module (section 4) | 1 |
| **Google Calendar** | Projet Google Cloud, écran de consentement OAuth, un accès par closer | Amine / Claude | Jours | Gratuit | 4 |
| **Anthropic (Claude)** | Clé existante pour l'Estimateur ; prévoir une clé **distincte** par usage (chatbot, vision, marketing) avec plafond de dépenses | Amine | Immédiat | Paiement à l'usage (section 4) | 2 |
| **Transcription vocale** | Service de transcription audio à choisir (non couvert par le choix de modèle de texte, à confirmer) ❓ | Décision | — | Faible | 4 |
| **n8n** | Instance (hébergée ou sur serveur), coffre d'accès (credentials), clé d'API, URL de webhooks signés | Décision D3 | Jours | Section 4 | 1 |
| **Hermes Agent** | Petit serveur, installation, clés de modèle, accès MCP limité à la passerelle ✅ projet libre (licence MIT) ; format exact des « skills » et installation à vérifier dans sa documentation officielle ❓ | Décision D3 | Phase 5 | Serveur + modèle | 5 |
| **Signature électronique** | Compte chez un fournisseur compatible avec le droit marocain ; modèles de mandat **validés par un juriste** | Décision D6 | Semaines | À chiffrer | 4 |
| **Higgsfield (créatifs)** | API officielle distincte du connecteur actuel : paiement à l'usage, clé sur `console.higgsfield.ai` ✅ (facultatif) | Amine | Immédiat | À l'usage | 5 |
| **PriceLabs** | Pas d'API prévue : l'import de rapports PDF / captures existant est conservé ✅ | — | — | — | — |
| **Supabase / Vercel** | Plans adaptés à un usage commercial (sauvegardes, pas de mise en veille) : voir risque R7 | Amine | Immédiat | Section 4 | 1 |

Tous les accès sont créés **par Amine** dans les comptes de l'entreprise ; aucune clé ne passe par le chat (consigne déjà appliquée) : elles sont saisies dans Vercel, dans n8n ou dans le coffre prévu.

## 2. Ce que disent les sources (faits clés)

- **Version d'API Meta** ✅ : le retrait de la v21.0 est annoncé pour le **21/01/2027** ; v27.0 annoncée le 04/11/2026. L'application utilise v21.0.
  [Meta — Graph API v27](https://developers.facebook.com/blog/post/2026/11/04/introducing-graph-api-v27-and-marketing-api-v27/) · [Meta — Graph API v26](https://developers.facebook.com/blog/post/2026/07/29/introducing-graph-api-v26-and-marketing-api-v26/)
- **Leads Meta** ✅ : le webhook ne donne que l'identifiant du lead (`leadgen_id`) ; les données se récupèrent ensuite avec `leads_retrieval`. La Page doit avoir installé l'application. [Meta — Lead Ads, récupération](https://developers.facebook.com/documentation/ads-commerce/marketing-api/guides/lead-ads/retrieving) · [Webhooks leadgen](https://developers.facebook.com/docs/graph-api/webhooks/getting-started/webhooks-for-leadgen)
- **API Marketing** ✅ : le niveau d'accès de base est accordé automatiquement ; passer au niveau supérieur demande revue et activité récente (seuils contradictoires selon les pages). [Meta — Marketing API Access Tier](https://developers.meta.com/blog/updates-to-ads-management-standard-access-feature/)
- **Tarifs WhatsApp ⚠️** (sources secondaires, la page officielle de Meta n'a pas pu être lue) : changement de grille au **01/10/2026** ; pour le Maroc, environ **0,041 $ par message marketing** et **0,023 $ par message « utility »** (contre ~0,0225 $ et ~0,004 $ en juillet 2026) ; surtout, les **réponses libres envoyées dans la fenêtre de 24 h** suivant un message du prospect seraient **désormais facturées par message** (jusqu'ici gratuites), y compris pour un chatbot ; les messages dans une fenêtre ouverte par une publicité « Click to WhatsApp » resteraient gratuits ; prochaine révision possible le 01/01/2027.
  [Gupshup](https://partner-docs.gupshup.io/changelog/october-2026) · [Wati](https://support.wati.io/en/articles/16954666-whatsapp-business-platform-api-pricing-changes-service-messages-and-click-to-message-ads) · [Courier](https://www.courier.com/blog/whatsapp-pricing-changes-october-2026) · [Kommo](https://support.kommo.com/docs/updated-pricing-rules-for-whatsapp-business) · [Meta](https://developers.facebook.com/documentation/business-messaging/whatsapp/pricing)
- **Coexistence WhatsApp** ⚠️ : permet d'utiliser le même numéro dans l'application WhatsApp Business **et** l'API ; les messages envoyés depuis le téléphone arrivent au webhook comme « échos » (utile pour détecter qu'un humain a repris la main). La liste des pays pris en charge est contradictoire selon les sources : Maroc **non vérifié**. [Meta](https://developers.facebook.com/documentation/business-messaging/whatsapp/embedded-signup/onboarding-business-app-users) · [360dialog](https://docs.360dialog.com/docs/hub/embedded-signup/whatsapp-coexistence)
- **Kommo** ✅ (documentation développeurs) : un robot externe peut dialoguer via (a) la **Chats API** (webhook à chaque message écrit dans Kommo, réponse par l'API) — l'envoi vers un canal existant comme WhatsApp exige le module « Chats API » et consomme son quota, (b) les « Salesbots » avec appel d'une adresse externe, (c) l'envoi de messages externes par Salesbot. Les webhooks ne sont envoyés qu'une fois (pas de relance automatique). Limite générale : 7 requêtes par seconde. [Chatbot privé](https://developers.kommo.com/docs/private-chatbot-integration) · [Module Chats API](https://developers.kommo.com/reference/chats-api-add-on) · [Webhooks de chat](https://developers.kommo.com/reference/receiving-chat-webhooks) · [Limites](https://developers.kommo.com/docs/limitations)
  Une discussion de développeurs signale qu'avec n8n, répondre dans une conversation WhatsApp native demande des identifiants de discussion particuliers ⚠️ : **c'est précisément ce que le test de 2 jours doit trancher.**
- **Hermes Agent** ✅ : projet libre (MIT) de Nous Research ; passerelle de messagerie ; « skills » compatibles avec le standard ouvert agentskills.io ; sait être client **et** serveur MCP ; s'exécute en local, Docker, SSH… Il crée aussi des skills à partir de son expérience : **cette fonction devra être désactivée ou soumise à validation** pour respecter la règle « un agent ne modifie pas ses propres règles ». Format exact des skills et installation : ❓ à lire dans la documentation officielle. [Documentation Hermes](https://hermes-agent.nousresearch.com/docs)
- **n8n** ⚠️ : version auto-hébergée gratuite sans limite d'exécutions mais à maintenir soi-même ; offres hébergées mesurées en exécutions mensuelles. Licence (usage interne d'entreprise) à confirmer sur le dépôt officiel. [Tarifs n8n](https://n8n.io/pricing)
- **Protection des données (Maroc)** ✅ : la prospection directe par message exige un **consentement préalable** (loi 09-08, art. 10) et la **déclaration préalable** du traitement à la CNDP (art. 12) ; sanctions possibles (art. 55, d'après la presse économique : amende de 20 000 à 200 000 DH et/ou emprisonnement de 3 mois à 1 an) ; pas de doctrine CNDP trouvée spécifiquement sur WhatsApp. [Fiche CNDP « Prospection »](https://www.cndp.ma/wp-content/uploads/2025/07/fiche_CNDP_Prospection_RT_fr.pdf) · [Médias24 sur les sanctions](https://medias24.com/2023/07/01/donnees-personnelles-ce-que-prevoit-la-loi-en-cas-de-violations/)
- **Higgsfield** ✅ : API distincte (paiement à l'usage, solde en dollars) ; les tarifs sont publiés par modèle. [Higgsfield API](https://higgsfield.ai/creator-hub/help-center/integrations/what-is-the-higgsfield-api)

## 3. Conformité : à faire valider par un juriste marocain
Je ne peux pas déclarer une intégration « conforme ». Points à soumettre avant la mise en production réelle (Phase 7) :
1. **Consentement** : texte exact du formulaire Meta (« j'accepte d'être contacté par WhatsApp… »), preuve conservée (texte, date, source). Pas de message automatique sans lui.
2. **Déclaration / autorisation CNDP** du traitement « prospection de propriétaires » et des conversations enregistrées.
3. **Transferts de données hors du Maroc** : prestataires d'IA, d'hébergement et de messagerie ; modalités, clauses, éventuelle autorisation.
4. **Enregistrement des conversations et des notes vocales** : information des personnes, durée de conservation.
5. **Droit d'opposition** : « stop » en français, anglais, arabe, darija → statut « ne pas contacter » immédiat et définitif ; suppression sur demande.
6. **Signature électronique** : niveau de signature reconnu pour un mandat de gestion ; modèle de mandat validé par un juriste (aucune clause n'est inventée par l'application).
7. **Durées de conservation** par type de donnée (leads sans suite, photos, conversations, mandats).

## 4. Coûts d'exploitation estimés (hors publicité)

**Hypothèses de volume** (celles du cahier des charges, modifiables, non garanties) : 4 000 MAD de publicité par mois, 22 MAD par lead → **≈ 180 leads/mois** ; 40 % qualifiés (≈ 73) ; 25 % de rendez-vous (≈ 18) ; 80 % de présence (≈ 14) ; 40 % de closing (**≈ 6 mandats/mois**) ; 2 500 MAD de chiffre d'affaires mensuel par logement.
Taux de change supposé : 1 $ ≈ 9,5 MAD (hypothèse). **Aucun de ces montants n'est un devis** : fourchettes à remplacer par les prix réels avant d'engager quoi que ce soit.

| Poste | Hypothèse de calcul | MAD / mois (bas → haut) |
|---|---|---|
| Messages WhatsApp (Meta) | 1 modèle d'accueil + 3 relances aux non-répondants + ~12 réponses du bot par conversation ; réponses libres gratuites (bas) ou facturées au tarif « utility » (haut) ⚠️ | 200 → 600 |
| Kommo | Plan de base (~25 $ ⚠️) + module Chats API si nécessaire (prix non établi ⚠️) | 250 → 450 |
| n8n | Auto-hébergé sur petit serveur (bas) ; offre hébergée (haut), ~10 000 exécutions/mois | 100 → 650 |
| Hermes (Phase 5) | Petit serveur | 50 → 190 |
| IA — chatbot | ≈ 12 échanges/lead ; modèle économique **Haiku 5.5** (0,10 / 0,50 $ par million de jetons) ≈ 0,005 $ par lead, ou **Sonnet 5.5** (2 / 10 $) ≈ 0,08 $ par lead | 10 → 150 |
| IA — analyse des photos | ≈ 73 dossiers × ~10 photos, Sonnet 5.5, ≈ 0,04 $ par dossier | 30 |
| IA — marketing (Sofia) | Analyse quotidienne (Sonnet) + synthèse hebdomadaire (Opus 5.5 : 4 / 20 $) | 100 → 300 |
| Transcription des notes vocales | ≈ 15 appels/mois | 50 → 150 |
| Supabase (plan avec sauvegardes) | ~25 $ ⚠️ | 240 |
| Vercel (usage commercial) | ~20 $ par utilisateur ⚠️, si le plan actuel est gratuit | 0 → 190 |
| Signature électronique | Selon fournisseur et volume | 150 → 500 |
| Créatifs Higgsfield (facultatif) | À l'usage | 0 → 300 |
| **Total estimé hors publicité** | | **≈ 1 200 → 3 700 MAD** |

Prix des modèles Claude : documentation Anthropic de référence ✅ (Haiku 5.5, Sonnet 5.5, Opus 5.5). Les autres prix sont ⚠️ ou ❓.

**Mise en perspective** (hypothèses, pas des résultats) : 6 mandats × 2 500 MAD = 15 000 MAD de chiffre d'affaires mensuel récurrent ajouté **chaque mois**, pour ≈ 4 000 MAD de publicité + ≈ 1 200 à 3 700 MAD d'outils, soit un coût d'acquisition publicitaire d'environ 700 MAD par logement signé. À comparer au coût réel d'un setter salarié (fixe + primes : montant à renseigner par Amine), qui ne grandit pas avec le volume sans embauche supplémentaire. Le coût d'**intégration** (mon temps) n'est pas inclus : il est détaillé en phases dans `04-roadmap.md`.

Chaque exécution enregistre son coût réel (jetons, appels) pour comparer prévisionnel et réalisé ; un budget mensuel par agent est configurable.

## 5. Risques et blocages

| # | Risque | Probabilité | Impact | Mesure |
|---|---|---|---|---|
| R1 | Meta retire la v21.0 le 21/01/2027 → plus de lecture des leads | Certaine | Haut | Passer à une version courante dès la Phase 1, avant la date |
| R2 | Facturation WhatsApp : les réponses du bot deviennent payantes ⚠️ | Probable | Moyen | Messages courts, étapes groupées, plafond par contact, budget WhatsApp suivi ; démarrage par « Click to WhatsApp » à étudier (fenêtre gratuite) |
| R3 | Kommo ne permet pas un bot propre (envoi libre, prise de relais, doublons) | Moyenne | Haut | **Test de 2 jours avant tout développement** ; options B/C prêtes (voir `00`) |
| R4 | Revue d'application Meta ou vérification d'entreprise longue | Moyenne | Moyen | Lancer les démarches dès la validation ; développer avec mocks en attendant |
| R5 | Modèles WhatsApp refusés ou numéro limité | Moyenne | Moyen | Modèles sobres et utiles, validation progressive, montée en charge graduelle |
| R6 | Tests faits sur la base de production (pas d'environnement séparé ?) | À confirmer | Haut | Projet Supabase « test » gratuit, comptes et numéros de test, mocks |
| R7 | Plan Vercel gratuit (usage non commercial, tâches quotidiennes seulement) ou Supabase sans sauvegardes ⚠️ | À confirmer | Moyen | Vérifier les plans ; passer aux offres adaptées avant la mise en production réelle |
| R8 | Conformité CNDP / consentement / transferts | Moyenne | Haut | Validation juridique avant la Phase 7 ; consentement enregistré dès la Phase 1 ; aucun envoi sans lui |
| R9 | Injection de consignes par un message de prospect | Moyenne | Haut | Analyse en sortie contrainte, sans outil ; passerelle ; test dédié |
| R10 | Qualité en darija / arabe insuffisante | Moyenne | Moyen | Mode assisté, mesure sur un échantillon, repli humain |
| R11 | Estimation trompeuse (données de marché anciennes ou absentes) | Moyenne | Haut | Règles existantes conservées : pas d'estimation sans données fiables, niveau de confiance, validation du closer avant envoi |
| R12 | Sur-construction par rapport au volume (180 leads/mois, un closer) | Moyenne | Moyen | Phases avec portes de décision ; Hermes et l'autonomie publicitaire en dernier |
| R13 | Entretien de serveurs (n8n, Hermes) par une équipe sans développeur | Moyenne | Moyen | Offres hébergées pour n8n ; sauvegarde, supervision, documentation de redémarrage ; alertes |
| R14 | Boucle ou doublon d'envois (échec de workflow) | Faible si passerelle | Haut | Idempotence, plafond par contact, kill switch, test dédié |
| R15 | Dépendance à une seule personne (closer = CEO) : capacité ≈ 18 rendez-vous/mois | Certaine | Moyen | Priorisation par scores ; multi-closer prévu dans le schéma |
| R16 | Les hypothèses commerciales (22 MAD/lead, 40 % de closing…) ne se vérifient pas | Probable | Moyen | Comparaison prévisionnel / réalisé dès les premiers mois ; décisions budgétaires sur données réelles |
| R17 | L'agent Hermes modifie ses propres compétences ou dépasse ses droits | Faible si cloisonné | Haut | Création automatique de skills désactivée ou validée ; outils limités à la passerelle ; aucune clé de dépense |
