# Supply Acquisition — 01 · Audit de l'application existante

Date : 10/12/2026 · Phase 0 · Statut : constat (aucune modification du code ni des données).

Méthode : lecture du code source (`src/`, 19 migrations SQL, tests, docs, `vercel.json`, `.env.example`), de la base de données
telle que décrite par les migrations, et recherche de chaque intégration visée par le cahier des charges dans le dépôt.
Tout ce qui est écrit ici a été lu dans le code. Ce qui ne peut pas se lire dans le code (plans payants, réglages Vercel/Supabase,
configuration réelle de Kommo) est marqué **« à confirmer »**.

## 1. Technique en place

| Sujet | Constat |
|---|---|
| Application | Next.js 16.3.8 (App Router), React 19.2.8, TypeScript, Tailwind v4, zod 4. Installable sur téléphone (PWA). |
| Base de données | Supabase (Postgres) : authentification e-mail + mot de passe, stockage de fichiers privés, **Row Level Security** (les droits sont appliqués par la base elle-même). |
| Hébergement | Vercel. 3 tâches planifiées quotidiennes (`vercel.json`) + Supabase `pg_cron`/`pg_net` pour la synchronisation iCal toutes les 30 minutes (script 0004). Plan Vercel : **à confirmer** (voir `03`, risque R7). |
| Intelligence artificielle | SDK `@anthropic-ai/sdk` (lecture des rapports PriceLabs, modèle `claude-opus-5-5` par défaut), couche « fournisseur » interchangeable (`src/lib/marche/ia/`). Réponses en JSON simple validé par l'application. Fonctionne en production (confirmé). |
| PDF / images | `pdf-lib` (rapports, factures, estimation 3 pages), `sharp` (images), `qrcode`. |
| Tests | 33 fichiers de tests (200 tests, 197 réussis ; les 3 échecs sont des tests de fuseau horaire propres à l'environnement de test). Test SQL des droits sur une vraie base Postgres en mémoire (`npm run test:sql`). |
| Migrations | 19 scripts SQL numérotés, tous relançables sans danger, **appliqués à la main dans le SQL Editor de Supabase** (pas d'outil de migration automatique). |
| Environnements | Un seul projet Supabase semble utilisé (variables uniques dans `.env.example`). Les déploiements « Preview » de Vercel partagent donc probablement la même base que la production : **à confirmer** (voir `03`, risque R6). |

## 2. Base de données existante, par domaine

| Domaine | Tables | Réutilisable pour Supply Acquisition |
|---|---|---|
| Identité et droits | `profiles` (types équipe / propriétaire / prestataire, administrateur), `permissions` (Voir / Modifier **par module**), `entreprise` ; fonctions `est_admin()`, `a_droit(module, niveau)`, `est_prestataire()` | **Oui.** Un nouveau module = une clé dans `src/lib/modules.ts`, sans toucher la base. Le principe « on ne donne pas un droit qu'on n'a pas » est déjà appliqué. |
| CRM | `crm_leads` (nom, téléphone, e-mail, ville, type de bien, source, campagne, 7 étapes, motif de perte, responsable, `meta_lead_id` unique, `logement_id`), `crm_appels`, `crm_etapes` (journal de chaque changement d'étape), `crm_webhook_journal`, `crm_biens` (**plusieurs logements par prospect**, déjà très détaillés : quartier, type, chambres, surface, capacité, standing, équipements, photos, exploitation actuelle, loyer, revenus, attentes) | **Oui, c'est la base de la fiche propriétaire / logement.** À enrichir (consentement, attribution, quelques champs de qualification). |
| Estimateur v2 | `estimations` (liée au prospect et au logement, instantané figé, statuts brouillon → validée → envoyée), `estimation_evenements`, `estimateur_parametres/offres/temoignages`, `marche_quartiers`, `marche_alias`, `marche_segments`, `marche_imports`, `marche_captures`, `marche_versions` (versions figées), `marche_comparables` | **Oui, ne pas refaire.** Calcul déterministe et testé (`src/lib/estimation/calcul.ts`), trois scénarios (prudent / central / haut), hypothèses modifiables, PDF 3 pages. |
| Marketing | `marketing_depenses` (saisie manuelle), `marketing_publications`, **Creative Intelligence** : `ci_angles`, `ci_creatives` (lien par `meta_ad_id`), `ci_performances` (import CSV Meta), `ci_imports`, `ci_reglages` (budget mensuel, CPL cible, seuils minimums) | **Oui** pour les angles, créatives et seuils. Les performances viennent aujourd'hui d'un import CSV : à remplacer par la lecture de l'API Meta. |
| Onboarding / logements | `logements` (propriétaire = simple texte `proprietaire_nom`, adresse, ICE), `onboarding_etapes` (8 étapes), `documents`, `logement_photos`, `logement_proprietaires` (lien avec un compte propriétaire) | **Oui** pour la transmission à Operations : l'action « Lead signé → démarrer l'onboarding » existe (`demarrerOnboarding`). |
| Tâches | `taches`, `tache_recurrences`, `tache_sous_taches`, `tache_pieces` | Oui pour les tâches et relances du closer. |
| Autres | Comptabilité, ménage, maintenance, stock, check-lists, RH, recrutement, stratégie | Hors périmètre, **non touchés**. |

Stockage privé (buckets) : `logements-photos`, `documents`, `operations`, `taches`, `rh`, `estimations`, `creatives`, `marche`.

## 3. Modules existants utiles, en détail

- **Réception des leads Meta** (`src/app/api/meta/leads/route.ts`, `src/lib/meta-leads.ts`) : webhook signé (vérification HMAC), récupération du lead chez Meta (Graph API), création dans `crm_leads`, anti-doublon par `meta_lead_id`, journal. Solide pour le volume actuel.
  Limites : (1) version de l'API figée à `v21.0` ; (2) seuls le nom de campagne et de pub sont gardés (pas d'identifiants de campagne, d'ensemble de pubs, de publicité ni de formulaire) ; (3) aucun consentement enregistré ; (4) si Meta ou le jeton échoue, le lead n'est pas réessayé (une ligne d'erreur dans le journal).
- **Site vitrine** (`src/app/api/site/leads/route.ts`) : demandes de « Revenue Audit » reçues avec un secret partagé, qualification détaillée déjà en notes. À conserver.
- **Fiche prospect** : appels, historique des étapes, logements, estimations ; passage « signé → onboarding ».
- **Estimateur** : voir tableau ci-dessus. L'estimation est aujourd'hui créée par un humain (parcours en 6 étapes) ; l'IA n'est utilisée que pour **lire** les rapports PriceLabs, avec validation humaine avant toute donnée de marché active. Il n'existe pas de calcul de « contribution Perfect Stay » (coûts variables par logement).
- **Droits** : par module (Voir / Modifier), appliqués dans la base. Un prestataire est toujours exclu des modules internes.
- **Journal** : `crm_webhook_journal` (réception) et `crm_etapes` (étapes). Pas de journal d'audit général.

## 4. Ce qui n'existe pas du tout

Recherché dans tout le dépôt : **aucune trace** de Kommo (hors mention dans le cahier des charges d'origine), n8n, Hermes, WhatsApp API (seulement des liens `wa.me`),
Google Calendar (le « Calendrier » de l'application sert aux réservations Airbnb par iCal), signature électronique, mandat de gestion, notifications,
temps réel, file d'attente de messages, journal d'audit général, suivi des coûts d'IA, base de connaissances, transcription audio.

## 5. Matrice : conserver, améliorer, créer

Priorités : **P0** urgent / sécurité · **P1** socle (phases 1-2) · **P2** phases 3-4 · **P3** phases 5-7.
« ✅ » = existe et fonctionne ; « — » = rien.

| Fonctionnalité | Existe | À améliorer | À créer | Dépendances | Priorité |
|---|---|---|---|---|---|
| Connexion, rôles, droits par module | ✅ | Ajouter le module « Supply Acquisition » (+ droits distincts pour Approbations et Agents) | — | `modules.ts` | P1 |
| Webhook leads Meta | ✅ | Version Graph API (`v21.0` retirée par Meta le 21/01/2027), identifiants de campagne / pub / formulaire, consentement, relance si échec de lecture | Rattrapage périodique des leads manqués | Meta App en mode « live », permission `leads_retrieval` | **P0** |
| Leads du site vitrine | ✅ | Marquer la source et le consentement | — | — | P1 |
| Fiche prospect (CRM) | ✅ | Statuts supplémentaires, langue, « ne pas contacter », assignation closer | Vue « opportunité » (1 par logement) | Décision D1 | P1 |
| Logements des prospects (plusieurs par propriétaire) | ✅ | Champs manquants : étage, ascenseur, charges, restrictions de copropriété, travaux, disponibilité | — | — | P1 |
| Déduplication | Partielle (`meta_lead_id`) | Téléphone normalisé + e-mail + logement ; jamais de fusion automatique de deux logements | Clés d'idempotence généralisées | — | P1 |
| Conversations WhatsApp, messages, consentements | — | — | Tables + historique + preuve de consentement | D1, D2 | P1 |
| Chatbot de qualification (machine à états + IA) | — | — | États, extraction structurée, base de connaissances, objections, langues | WhatsApp, LLM | P1-P2 |
| Relances configurables | — | — | Séquences, arrêt automatique, liste « non qualifiés » | WhatsApp (modèles approuvés) | P2 |
| Reprise humaine (Human Takeover) | — | — | Bouton, verrou « un seul répond » | D1 | P2 |
| Réception et stockage des photos / vidéos | Partiel (photos de logement, `estimations`) | — | Collecte WhatsApp, miniatures, doublons, rattachement au logement | Bucket privé | P2 |
| Analyse IA des photos | — | — | Vision, classification, niveau de confiance, éléments à vérifier | LLM | P2 |
| Base de données de marché PriceLabs | ✅ | — | — | — | — |
| Lecture IA des rapports PriceLabs | ✅ (fonctionne) | — | — | — | — |
| Calcul d'estimation (3 scénarios, hypothèses) | ✅ | Mode « automatique » sans parcours humain ; fraîcheur des données | CA Perfect Stay, **contribution** (coûts variables) | Estimateur | P2 |
| Rapport PDF d'estimation | ✅ | Génération automatique en brouillon, envoi validé par le closer | — | PDF existant | P2 |
| Double score + indice de confiance | — | — | Calcul déterministe, pondérations versionnées, historique | Estimateur | P2 |
| Acquisition Center (tableau de bord, galerie, fiche, pipeline) | — | — | Écrans | Composants UI existants | P2 |
| Rendez-vous Google Calendar | — | — | Disponibilités, créneaux, rappels | Google OAuth | P3 |
| Briefing avant appel | — | — | Fiche automatique | Scores, estimation | P3 |
| Notes vocales et comptes rendus | — | — | Transcription, extraction, validation humaine | Service de transcription | P3 |
| Mandat de gestion + signature électronique | — | — | Modèle validé, versions, suivi | Juridique, fournisseur de signature | P3 |
| Transmission à Operations | Partiel (`demarrerOnboarding`) | Transmettre photos, estimation, conditions, travaux | Événement de transmission, Account Manager | Onboarding | P3 |
| Marketing : dépenses, publications, angles, créatives | ✅ | — | — | — | — |
| Performances Meta | Import CSV | Lecture API Meta (lecture seule d'abord) | Métriques par jour, par campagne / ensemble / pub | Meta Marketing API | P3 |
| Attribution lead → rendez-vous → mandat → logement actif | Partielle (`campagne`) | Identifiants Meta complets | Table d'attributions, événements de conversion | — | P3 |
| Création / pilotage de campagnes par API | — | — | Brouillons, validation, lancement, pause, budgets | Marketing API (niveau d'accès), décision D5 | P3 |
| Agents (Sofia, Adam), missions, permissions, kill switch | — | — | Registre, passerelle, journal, validations | — | P1 (socle) |
| Centre de validation (Approval Center) | — | — | Écrans + expirations | Agents | P3 |
| Suivi des exécutions, erreurs, coûts IA | — | — | Journal, écran de monitoring | — | P1 |
| Événements métier fiables (doublons, relances) | — | — | Table d'événements (« outbox ») + envoi signé | `pg_cron`/`pg_net` déjà utilisés | P1 |
| Rapports CEO (jour, semaine, mois) | — | — | Génération + diffusion | Données | P3 |
| Multi-ville | Partiel (`marche_quartiers.ville`) | — | Table `villes`, rattachement des campagnes et missions | — | P1 |
| Tests (unitaires, base de données) | ✅ | — | Scénarios : voir `04-roadmap.md` | Outils en place | P1 |

## 6. Points d'attention sur l'existant

| # | Constat | Gravité |
|---|---|---|
| A1 | `VERSION_GRAPH = "v21.0"` : Meta annonce le retrait de la v21.0 le **21/01/2027** (billets Meta des versions 26 et 27). Un lead pourrait ne plus être lu. Correction d'une ligne + test, à faire en premier. | Haute |
| A2 | Si la lecture d'un lead échoue (jeton expiré, erreur Meta), le lead est perdu silencieusement (une ligne de journal). | Haute |
| A3 | Aucun consentement n'est enregistré : à régler avant tout message automatique (voir `03`). | Haute |
| A4 | Deux « CRM » possibles (celui de l'application et Kommo, cité dans le cahier d'origine) : risque de doublons si Kommo reçoit aussi les leads Meta directement. | Haute |
| A5 | Le propriétaire n'est pas une entité : c'est un lead, puis du texte dans `logements`. Suffisant pour la phase 1 ; une consolidation propre pourra venir plus tard sans casser l'existant. | Moyenne |
| A6 | `ci_reglages` est en euros par défaut ; le budget Meta est pensé en MAD. La devise réelle du compte publicitaire est à confirmer avant toute règle budgétaire. | Moyenne |
| A7 | Les migrations sont appliquées à la main : il faudra un script par phase, un script de retour arrière et une sauvegarde avant chaque application. | Moyenne |
| A8 | Pas de notifications ni de temps réel aujourd'hui (voulu à l'époque). À ajouter pour les validations et alertes. | Moyenne |
