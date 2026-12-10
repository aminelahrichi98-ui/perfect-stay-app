# Supply Acquisition — Phase 0 : synthèse et décisions à valider

Pôle 01 (Sofia, Adam, closers) · Date : 10/12/2026.

**Statut : proposition à valider. Rien n'a été développé ni modifié dans l'application, et aucune action externe n'a été faite : aucun message, aucune dépense, aucune connexion à un service.**

| Fichier | Contenu |
|---|---|
| `00-synthese.md` | Ce fichier : l'essentiel et les décisions à prendre |
| `01-audit.md` | Audit de l'existant et matrice conserver / améliorer / créer |
| `02-architecture.md` | Architecture cible, flux de données, synchronisation Kommo, modèle de données, sécurité |
| `03-integrations-couts-risques.md` | Accès nécessaires, conformité, coûts d'exploitation, risques, sources |
| `04-roadmap.md` | Phases, portes de décision, workflows, tests |

## 1. L'essentiel

1. **L'application a déjà une bonne partie des briques** : réception des leads Meta, CRM avec plusieurs logements par propriétaire, Estimateur v2 (base de marché PriceLabs, trois scénarios, PDF), onboarding, droits par module, stockage privé, tests. Je les réutilise, je ne les reconstruis pas.
2. **Il n'existe encore ni WhatsApp, ni Kommo, ni n8n, ni Hermes, ni Google Calendar, ni signature électronique, ni notifications, ni file d'attente.**
3. **Principe d'architecture** : l'application est le cerveau et le tableau de bord ; n8n enchaîne les étapes ; l'IA lit, classe et rédige mais **ne calcule pas les chiffres**. Toute action sensible (envoyer un message, dépenser, lancer une campagne) passe par une **passerelle de l'application** qui applique budgets, validations et boutons d'arrêt. Aucun agent n'a accès direct à la base ni aux clés qui dépensent de l'argent.
4. **Ordre de construction** : capter et qualifier (phases 1-2), analyser et noter (3), assister le closing (4), puis seulement le marketing (5 en lecture seule, 6 avec autonomie limitée), mise en production progressive (7). Pas d'autonomie publicitaire avant d'avoir des données réelles.
5. **Le point à trancher en priorité** : comment WhatsApp, Kommo et l'application se partagent le travail (D1-D2). Je recommande un **test technique de 2 jours** avant de m'engager, parce que la documentation de Kommo montre des contraintes réelles pour un robot.
6. **Volume réaliste** (hypothèses du cahier des charges, non garanties) : 4 000 MAD de publicité à 22 MAD par lead ≈ 180 leads par mois, ≈ 6 mandats par mois. Je dimensionne pour ce volume tout en préparant la croissance (multi-ville, multi-closer). Je ne construis pas pour 1 000 logements dès maintenant.
7. **Coût d'exploitation estimé hors publicité : environ 1 200 à 3 700 MAD par mois** (fourchette large, sans devis).
8. **Il me faut ta décision sur 10 points** (section 4) et quelques informations (section 5).

## 2. Trois constats à connaître tout de suite

### 2.1 La réception des leads Meta a une date limite
Le code utilise la version `v21.0` de l'API de Meta. Meta annonce son **retrait le 21/01/2027** (dans six semaines). Sans mise à jour, des leads pourraient ne plus être lus. C'est une correction d'une ligne avec test, à faire **en premier**. Je peux la livrer indépendamment du reste, dès ton accord.

### 2.2 WhatsApp : la facturation a changé en octobre 2026 (à confirmer)
D'après plusieurs sources secondaires (la page officielle de Meta n'a pas pu être lue), depuis le 01/10/2026 les réponses libres d'un chatbot envoyées dans la fenêtre de 24 heures seraient **facturées par message**, alors qu'elles étaient gratuites ; le tarif « marketing » pour le Maroc serait d'environ 0,041 $ par message, le tarif « utility » d'environ 0,023 $. Impact estimé : **200 à 600 MAD par mois** pour 180 leads. Ce n'est pas bloquant, mais cela impose des conversations courtes, un plafond par contact et un suivi du coût. À reconfirmer avant d'engager le budget.

### 2.3 Kommo : un robot ne s'y branche pas « tout seul »
Pour envoyer des messages dans une conversation WhatsApp native de Kommo, la documentation indique qu'il faut le module complémentaire **« Chats API »** (avec quota de messages), ou passer par des « Salesbots » ; chaque webhook n'est envoyé qu'une fois. C'est faisable, mais ce n'est pas garanti propre pour : répondre dans la même conversation, détecter qu'un humain a repris la main, éviter les doublons. D'où le test de 2 jours.

## 3. Ce qui existe, ce qui manque, en une ligne chacun

- **Existe et réutilisé** : droits, CRM et logements de prospects, webhook Meta, site vitrine, Estimateur et PDF, Creative Intelligence, onboarding, tâches, stockage, tests.
- **À améliorer** : webhook Meta (version, identifiants de campagne, consentement, rattrapage), étapes du CRM (mapping avec les 18 étapes), estimation en mode automatique, performances Meta (API au lieu de CSV).
- **À créer** : chatbot et relances, collecte et analyse de photos, double score et indice de confiance, Acquisition Center, rendez-vous, briefing, notes vocales, mandats et signature, transmission à Operations, passerelle d'agents, centre de validation, monitoring, attribution jusqu'au logement actif, rapports.

## 4. Décisions à valider

| # | Décision | Ma recommandation | Pourquoi | Avant |
|---|---|---|---|---|
| **D1** | **Partage des rôles Kommo / application / WhatsApp.** A : Kommo devant (boîte de réception, pipeline), application derrière (données, scores) — c'est ton choix initial. B : numéro relié directement à l'API de Meta, Kommo en miroir. C : sans Kommo, tout dans l'application. | **A, conditionnée au test de 2 jours.** Si le test échoue : B. C seulement si tu veux abandonner Kommo. | A respecte la pile validée et donne gratuitement une boîte de réception et la reprise humaine ; mais elle a des limites à prouver. C est la plus simple à maintenir mais demande de construire une boîte de réception complète. | Phase 1 |
| **D2** | **Canal WhatsApp** : numéro dédié aux propriétaires, relié à quel fournisseur (suite de D1). | Un numéro dédié ; décision selon le résultat du test et ta situation actuelle (voir section 5). | Un numéro ne peut être relié qu'à un fournisseur d'API à la fois. | Phase 1 |
| **D3** | **Hébergement** de n8n et d'Hermes, et qui les surveille. | n8n en **offre hébergée** ; Hermes seulement en Phase 5, sur petit serveur, si la valeur est démontrée. | Tu n'as pas d'équipe technique : éviter les serveurs à entretenir tant que possible. | Phase 1 (n8n), 5 (Hermes) |
| **D4** | **Environnement de test et dépenses d'outils** : projet Supabase « test » gratuit ; plans payants éventuels (Supabase avec sauvegardes, Vercel usage commercial, Kommo + module, n8n, signature). | Créer l'environnement de test ; **aucune dépense sans ton accord écrit**, avec un plafond mensuel d'outils que tu fixes. | Ne jamais tester sur les vraies données ni envoyer de vrais messages. | Étape 0 |
| **D5** | **Autonomie marketing.** | Phase 5 en **lecture seule** ; niveau 2 (suspension, réallocation limitée) seulement après plusieurs semaines de données et avec des seuils fixés par toi ; niveau 3 toujours validé par toi. | Pas d'optimisation agressive sur un échantillon trop petit (≈ 180 leads par mois). | Phase 5 |
| **D6** | **Signature électronique et mandat.** | Choisir un fournisseur compatible avec le droit marocain avec ton juriste ; fournir **ton modèle de mandat validé**. | Je n'invente aucune clause. | Phase 4 |
| **D7** | **Validation juridique / CNDP** : consentement, déclaration, transferts, conservation, enregistrement des conversations. | Mandater un juriste dès maintenant ; livrable avant la Phase 7. | Sanctions prévues pour la prospection sans consentement ; je ne peux pas déclarer la conformité. | Avant Phase 7 (texte de consentement : Phase 1) |
| **D8** | **Langues.** | Français, anglais, arabe au lancement ; **darija en mode assisté** (le bot propose, un humain valide) jusqu'à mesure de fiabilité. | Fiabilité du darija non démontrée. | Phase 2 |
| **D9** | **Ordre et portes des phases** (`04-roadmap.md`), y compris Hermes optionnel en Phase 5. | Accepter ; chaque phase se termine par ta validation. | Valeur tôt, risque maîtrisé. | Maintenant |
| **D10** | **Transcription vocale** (notes du closer) et éventuel second fournisseur d'IA. | Choisir en Phase 4 après comparaison qualité / coût / confidentialité. | Non couvert par le choix de modèle de texte, à confirmer. | Phase 4 |

## 5. Informations dont j'ai besoin (par ordre d'utilité)

1. **Kommo** : as-tu un compte, quel plan, l'intégration native « Facebook Lead Ads » est-elle activée, et ton numéro WhatsApp actuel est-il déjà relié à Kommo (comment) ?
2. **Meta** : nom de l'application Meta utilisée pour les leads, en mode « live » ou non, vérification d'entreprise faite, **devise du compte publicitaire** (MAD, EUR ou USD).
3. **Plans actuels** de Vercel et de Supabase (gratuit ou payant), et s'il existe un second projet de test.
4. **Plafond mensuel** d'outils que tu acceptes d'engager.
5. **Textes à fournir** (Phase 2) : présentation de Perfect Stay, services, commissions autorisées, offres actives, questions fréquentes, réponses aux objections.
6. **Modèle de mandat** validé (Phase 4) et, si tu le souhaites, le coût réel d'un setter pour la comparaison.
7. Qui sera closer en plus de toi, et quand.

Je ne te demande jamais de me coller une clé secrète dans le chat : elles se saisissent dans Vercel ou dans n8n, comme pour l'Estimateur.

## 6. Ce que je n'ai pas pu vérifier

- Les pages officielles de Meta (tarifs WhatsApp), de Kommo et d'Hermes n'étaient pas accessibles depuis mon environnement : ces faits viennent de recherches web (sources dans `03`). **À reconfirmer** : tarifs WhatsApp Maroc, prix du module Kommo « Chats API », seuils de l'API Marketing, disponibilité de la coexistence WhatsApp au Maroc, format exact des « skills » d'Hermes.
- Ta configuration réelle : plans Vercel et Supabase, état de Kommo, compte et application Meta.
- Aucune intégration n'a été testée : je ne prétends pas qu'une intégration fonctionne tant qu'elle n'est pas testée.

## 7. Suite proposée

1. Tu relis ce dossier et tu me réponds sur **D1 à D10** (même un « d'accord avec tes recommandations » suffit pour commencer).
2. Je livre l'**Étape 0** (≈ 3 à 4 jours) : mise à jour de la version Meta + rattrapage des leads, sauvegarde et environnement de test, **test technique Kommo**. Chaque changement de code passe par une demande de fusion que tu valides, comme d'habitude.
3. Selon le résultat du test, nous figeons D1-D2 et je démarre la **Phase 1**.
