# Intégration Kommo × Perfect Stay — 04 · Plan d'implémentation

Date : 13/12/2026 · Phase 0 · Statut : **proposition à valider**.

Règles de conduite : une phase à la fois, **une demande de fusion par phase**, chaque migration livrée en SQL à exécuter à la main par vous dans Supabase (relançable, avec retour arrière), **aucune activation en production sans votre accord** (l'intégration est livrée **désactivée**, avec un interrupteur global), aucune donnée existante supprimée, un compte ou un pipeline de **test** pour tout ce qui touche Kommo.
À la fin de chaque phase je vous présente : fonctionnalités réalisées, fichiers modifiés, migrations, tests réalisés et résultats, limites restantes, décisions à valider, phase suivante. Je ne passe pas à la suivante s'il reste une erreur bloquante.
Durées = journées de développement (ordre de grandeur) ; le calendrier dépend surtout de vos validations et de la disponibilité du compte Kommo de test. **Total indicatif : 55 à 85 jours de développement.**

## Phase 1 — Fondation technique (5 à 8 jours)

**Avant tout code qui en dépend : vérifications sur un compte de test** (liste dans `03` §7), restituées dans un court rapport : format réel des webhooks, signature, auteur des changements de champ, API Files, accès aux photos WhatsApp, attribution Meta d'un vrai lead, création de champs avec codes, droits du jeton longue durée. Si un point échoue, l'architecture est ajustée **avant** la suite.
- Migration `0021` (connexion chiffrée, mappings, liens externes, boîte d'événements, journal, conflits, audit).
- `src/lib/kommo/` : client API (jeton, limitation de débit, reprises, erreurs 401/403/429/5xx), chiffrement, lecture des pipelines / statuts / utilisateurs / champs / motifs de perte.
- Écran `Paramètres > Intégrations > Kommo` (administrateur) : connexion, test, choix du pipeline, mapping des champs / statuts / utilisateurs, « Préparer les champs » en **simulation puis création**, activation / suspension, déconnexion, supervision de base.
- Guide de configuration Kommo (pipeline, champs, Salesbots PS-01 à PS-13, heures de service, SLA) pour que **vous** configuriez Kommo sans que l'application ne le duplique.
- Tests : chiffrement, client avec faux serveur Kommo (401, 403, 429, 5xx, reprise), alertes de mapping, aucun secret dans les journaux ni côté navigateur, accès à la table du jeton refusé à tout utilisateur.
- **Porte** : connexion réelle de test réussie, rapport de vérification sans point bloquant.

## Phase 2 — Synchronisation CRM (10 à 14 jours)

- Migrations `0022` (opportunités, `proprietaires`, **portée « dossiers attribués »** et règles de sécurité) et `0023` (stockage analytique minimal).
- Route de webhook sécurisée + boîte d'événements + traitement + reprise + **réconciliation** (en simulation d'abord) + **import historique contrôlé** (simulation obligatoire, aucun import massif sans votre accord).
- Création / mise à jour / suspension des opportunités selon l'éligibilité (validation par un valideur autorisé), contacts, doublons, idempotence, désordre des événements.
- Écrans : liste et fiche des opportunités (mention « Source : Kommo », bouton « Ouvrir dans Kommo », historique de synchronisation) ; supervision (événements, erreurs, relance).
- **Interrupteur de la réception Meta existante** ; repointage du CPL Marketing et de l'alerte « écart avec le CRM » (PR #28) sur le stockage analytique ; indicateurs du dashboard conservés par la correspondance des étapes.
- Tests : §26.1 (synchronisation) et §26.4 (permissions) de la mission, plus **non-régression** du CRM, des droits existants (test SQL étendu) et des indicateurs.
- **Porte** : sur le pipeline de test, un lead non validé ne crée rien, un lead validé crée une seule opportunité, aucun doublon, droits SDR / closer / CEO vérifiés.

## Phase 3 — Estimateur (9 à 13 jours)

- Sélecteur limité aux opportunités de l'utilisateur ; préremplissage ; blocages côté serveur (validation, SDR non attribué, opportunité suspendue).
- **Audit écran par écran** de ce que verrait un SDR (aucune marge, aucune donnée financière interne).
- **PDF serveur** : test de faisabilité de l'option A (Chromium) en début de phase, repli option B ; stockage privé, versions, accès authentifié ou lien temporaire.
- Écriture dans Kommo : champs d'estimation, fichier en pièce jointe (ou lien sécurisé + note) ; statut *Envoyée* contrôlé et tracé comme déclaratif.
- Tests : §26.2 (estimation) + non-régression de l'Estimateur existant et du PDF actuel.
- **Porte** : estimation générée sans ressaisie, PDF présent dans Kommo, versions conservées.

## Phase 4 — Calendrier et visites (12 à 18 jours)

- Décision Google (compte de service ou OAuth, question Q5) ; migration `0024`.
- Paramètres modifiables par le CEO, disponibilités et congés du closer, **fonction de réservation transactionnelle**, contrainte d'exclusion, créneaux en heure de Casablanca, interface en peu de clics.
- Google Calendar (disponibilités en « occupé / libre », événements), écritures Kommo (champs + tâche, sans doublon avec les automatisations Kommo), **échecs partiels** gérés, rapprochement des modifications faites dans Kommo, tâches de rappel.
- Tests : §26.3 (visites), dont conditions bloquantes, septième visite, déplacement, réservation simultanée, annulation, report, **changement d'heure** (tests sur la base, indépendants des données de fuseau de l'environnement de test), échecs Google / Kommo.
- **Porte** : visite de test confirmée de bout en bout ; aucune double réservation.

## Phase 5 — Closing et onboarding (8 à 12 jours)

- Synchronisation des contrats (statut, mandat signé copié dans le stockage privé, date) ; contrôles à « Closed Won » ; création idempotente du propriétaire, du logement (jamais « actif »), du mandat, de l'onboarding existant, affectation à l'Onboarding Manager (règle à définir, Q3), notification ; alerte et régularisation si dossier incomplet.
- Closed Lost (motif, annulations, historique conservé) ; réactivation sans doublon ; nouvelle validation obligatoire d'un logement précédemment refusé.
- Tests : §26.5, dont webhook « Closed Won » reçu plusieurs fois (un seul onboarding), accord verbal (aucun onboarding), contrat manquant (alerte).
- **Porte** : un mandat signé de test crée un dossier d'onboarding unique.

## Phase 6 — Reporting (8 à 12 jours)

- Section « Sales Performance » du dashboard (CEO) : entonnoir, SDR, closer, délais ; **chaque dénominateur défini par écrit** avant d'afficher un taux ; distinction **événements d'une période / cohortes** ; filtres (date, SDR, closer, source, campagne si disponible, quartier, typologie, statut) ; objectifs configurables (valeurs initiales de la mission, présentées comme hypothèses de pilotage).
- Indicateurs financiers réservés au CEO (budget publicitaire repris du Marketing, jamais inventé).
- Supervision complète de l'intégration.
- Tests : exactitude des indicateurs sur un jeu de données fictif, confidentialité côté SDR.

## Phase 7 — Validation finale (5 à 8 jours)

- Tests de bout en bout du parcours complet (critères 1 à 20 de la mission), **audit de sécurité** (checklist : accès par URL, API, recherche, export, fichiers, jetons, journaux, droits après désactivation), **non-régression complète** (§26.6), documentation (`docs/kommo/` définitive : architecture, configuration, variables, authentification, mappings, webhooks, règles, doublons, permissions, calendrier, estimateur, onboarding, résolution d'erreurs, déploiement, **retour arrière**, **désactivation**) et mise à jour de `CLAUDE.md` sans écraser l'existant.
- Déploiement contrôlé : intégration livrée désactivée → activation sur le pipeline de test → import historique en simulation → activation progressive après votre accord.

## Transversal

- **Retour arrière** à chaque phase : suspension de l'intégration (interrupteur), retour du code (revert de la demande de fusion), scripts SQL de retrait ; les données de Kommo ne sont jamais modifiées sans écriture explicite documentée.
- **Variables d'environnement prévues** (valeurs jamais dans le code) : `KOMMO_CHIFFREMENT_CLE` (clé de chiffrement), `KOMMO_WEBHOOK_JETON` (adresse secrète) ; le jeton Kommo lui-même est saisi dans l'écran d'administration. `CRON_SECRET` existe déjà.
- **Dépendances externes** : un compte Kommo (plan Advanced au minimum) avec un pipeline de test, Google Cloud (Phase 4, gratuit).
