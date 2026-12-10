# Supply Acquisition — 04 · Roadmap technique

Date : 10/12/2026 · Phase 0 · Statut : proposition à valider.

Principes : chaque phase est **livrée, testée, documentée et utilisable** avant la suivante ; chaque phase se termine par une **porte de décision** (tu valides, ou on corrige) ; rien n'est activé en réel sans ton accord explicite ; tout ce qui attend un accès externe est développé **avec des simulations (mocks)** et marqué « bloqué par … » tant qu'il n'est pas testé en réel.

Les durées sont des **ordres de grandeur** en journées de développement (mon temps) ; le calendrier réel dépendra surtout des validations externes (Meta, WhatsApp, Kommo, juriste). Total indicatif : **70 à 100 journées de développement, soit 4 à 6 mois calendaires** avec les attentes externes.

## Étape 0 — Avant la Phase 1 (≈ 3 à 4 jours, après ta validation)

| # | Action | Pourquoi |
|---|---|---|
| 0.1 | Passer la réception des leads Meta à une version d'API courante, avec test ; ajouter la lecture de `ad_id`, `adset_id`, `campaign_id`, `form_id` | Version `v21.0` retirée le 21/01/2027 ; attribution complète |
| 0.2 | Rattrapage des leads manqués (lecture périodique des formulaires) | Un lead ne doit plus se perdre en silence |
| 0.3 | Sauvegarde complète de la base, test de restauration | Avant toute migration |
| 0.4 | Créer un projet Supabase « test » (gratuit) et un second environnement de déploiement | Aucun test sur les vraies données |
| 0.5 | **Test technique Kommo** (voir ci-dessous) | Trancher D1/D2 sur des faits |

### Test technique Kommo (2 jours, avec un numéro et un compte de test)
Objectif : savoir si l'option A (Kommo devant, application derrière) tient.
1. **T1 — Recevoir** : un message WhatsApp entrant arrive dans n8n (texte, identifiant de conversation, contact) via les webhooks Kommo.
2. **T2 — Répondre** : n8n envoie une réponse libre dans **la même** conversation WhatsApp ; elle apparaît dans la boîte Kommo ; relevé du quota consommé (module Chats API).
3. **T3 — Prise de relais** : un message écrit par un humain dans Kommo est détecté (auteur) et coupe le bot ; création / mise à jour d'un contact et d'une affaire avec champs personnalisés, sans doublon en cas de répétition.
- **Réussite** : T1 à T3 fonctionnent sans manipulation manuelle, avec un coût mensuel acceptable.
- **Échec** → option B (numéro relié directement à l'API WhatsApp de Meta, Kommo en miroir, prise de relais par la coexistence ou par une boîte de réception dans l'application) ; option C (sans Kommo) seulement si tu décides d'abandonner Kommo.

## Phase 1 — Infrastructure commerciale (8 à 12 jours)

**Objectif** : tout lead Meta arrive, une seule fois, avec son consentement et son attribution, dans l'application et dans Kommo, avec un tableau de suivi des exécutions et des boutons d'arrêt.

- Migration `0020` : `villes`, `agents`, `agent_cles`, `agent_controles` (kill switch), `evenements`, `journal_audit`, `workflow_executions`, `erreurs`, `integrations`, `acq_consentements`, colonnes de `crm_leads` (langue, consentement, « ne pas contacter », identifiants Kommo / Meta). Retour arrière fourni.
- Module « Supply Acquisition » dans le menu et les droits (accès administrateur d'abord).
- **Passerelle d'agents v1** : authentification, actions typées, idempotence, journal, kill switch global.
- **ACQ-01** import des leads Meta (clés d'idempotence) · **ACQ-02** déduplication et synchronisation Kommo · **ACQ-24** gestion des erreurs et relances d'exécution · écran « Monitoring » minimal.
- Correspondance des étapes figée et indicateurs existants relus (aucun indicateur ne change de sens).
- Tests : scénarios 1, 2, 3, 4, 5, 6, 33, 34, 35, 37.
- **Bloqué par** : compte Kommo, accès Meta (`leads_retrieval`), décisions D1 à D4.
- **Porte** : un lead de test traverse la chaîne ; le même webhook rejoué ne crée rien de plus ; le kill switch coupe tout.

## Phase 2 — Qualification automatisée (12 à 18 jours)

**Objectif** : le propriétaire est contacté et qualifié par WhatsApp, dans le respect du consentement ; le closer peut reprendre la main.

- Migration `0021` : `acq_conversations`, `acq_messages`, `acq_medias`, `acq_opportunites`, `acq_connaissances`, `acq_objections`, `acq_sequences_relance`, `acq_relances`, champs de qualification de `crm_biens`.
- Machine à états, extraction structurée (appel typé de l'application, modèle économique), base de connaissances validée par toi, réponses d'objection validées.
- **ACQ-03** premier contact (modèle WhatsApp approuvé) · **ACQ-04** qualification · **ACQ-05** collecte et stockage des médias · **ACQ-10** relances · **ACQ-11** réactivation (seulement si consentement).
- Prise de relais humaine (verrou « un seul répond »), « ne pas contacter » immédiat.
- Tests : scénarios 7, 8, 9, 10, 18, 19, 20, 36.
- **Bloqué par** : WhatsApp Business vérifié + modèles approuvés ; textes validés (base de connaissances, objections, consentement) ; mesure de la qualité en darija.
- **Porte** : 20 conversations de test réalistes, aucun envoi hors règles, aucune invention de réponse.

## Phase 3 — Property Intelligence et Acquisition Center (12 à 18 jours)

**Objectif** : chaque dossier arrive au closer avec photos analysées, estimation, scores et niveau de confiance ; le closer travaille dans l'application.

- Migration `0022` : `acq_analyses`, `acq_scores`, `acq_config_scores`, extensions de `estimations` (origine automatique, CA Perfect Stay, **contribution**).
- **ACQ-06** analyse des photos · **ACQ-07** estimation automatique (calcul existant, brouillon + PDF, validation du closer avant envoi) · **ACQ-08/09** scores · **ACQ-12** notification des opportunités.
- Écrans : tableau de bord, galerie d'opportunités, fiche détaillée, pipeline, configuration des scores ; actions rapides **réversibles**.
- Tests : scénarios 11, 12, 13, 14, 15, 16, 17, 21.
- **Porte** : sur 10 dossiers réels, tu juges les scores cohérents ; aucun chiffre sans donnée de marché fiable.

## Phase 4 — Assistance au closing (15 à 22 jours)

**Objectif** : de la sélection du logement à la transmission à Operations, l'administratif est automatisé ; toute décision financière ou contractuelle reste validée par toi.

- Migration `0023` : `acq_rendez_vous`, `closers_agendas`, `acq_notes`, `acq_offres`, `acq_mandats`, `acq_mandat_versions`, `acq_signatures`, `acq_transmissions`.
- **ACQ-13/14** rendez-vous et Google Calendar · **ACQ-15** briefing · **ACQ-16/17** notes vocales (transcription, extraction, proposition de mise à jour validée) · **ACQ-18/19/20** mandat, signature, relances · **ACQ-21** transmission à Operations (onboarding existant enrichi).
- Tests : scénarios 22 à 30.
- **Bloqué par** : Google Calendar (accès), fournisseur de signature (D6), **modèle de mandat validé par un juriste**, service de transcription.
- **Porte** : un mandat de test complet, de la sélection à la fiche logement créée.

## Phase 5 — Sofia, marketing en lecture seule (10 à 15 jours)

**Objectif** : mesurer ce qui est réellement rentable (coût par lead qualifié, par rendez-vous, par mandat) et recommander, **sans rien modifier dans Meta**.

- Migration `0024` : `marketing_campagnes/ensembles/annonces`, `marketing_metriques_jour`, `marketing_budgets`, `marketing_attributions`, `marketing_experiences`, `marketing_regles`, `agent_missions`, `agent_executions`, `agent_actions`, `agent_permissions`.
- **MKT-01** collecte Meta · **MKT-02** croisement avec le CRM · **MKT-03** détection des campagnes déficitaires · **MKT-04** veille concurrentielle · **MKT-05** briefs créatifs (réutilise Creative Intelligence) · **MKT-09 / ACQ-22** attribution jusqu'au logement activé · **MKT-11 / ACQ-23** rapports.
- **Hermes** : **porte de décision** — si ces analyses sont déjà bien servies par des workflows n8n + modèle, Hermes n'est ajouté que pour la veille et la recherche (valeur démontrée) ; installation après lecture de sa documentation officielle, sans création automatique de skills.
- Tests : scénario 31.
- **Porte** : les chiffres de la période coïncident avec Meta Ads Manager (écart expliqué) ; tu reçois les rapports.

## Phase 6 — Autonomie contrôlée (10 à 15 jours)

**Objectif** : Sofia peut agir, **dans des limites que tu fixes**, avec validation pour tout ce qui sort du cadre.

- Centre de validation (demande, justification, risques, coût, alternatives ; approuver / refuser / modifier / demander une analyse ; expiration) ; budgets (mensuel, quotidien, par ville, par campagne, variation maximale, seuils, volume minimal de données) ; niveaux d'autonomie 1-2-3.
- **MKT-06** préparation de campagne · **MKT-07** activation (autorisation requise) · **MKT-08** suspension automatique au seuil · **MKT-10** nouvelle ville (ordre de mission validé).
- Monitoring complet, coûts d'IA, alertes critiques, kill switch par agent et par workflow.
- Tests : scénarios 32, 38 (+ rejeu des scénarios 33 à 37).
- **Porte** : aucune dépense possible hors limites, démontré par des tests d'attaque (tentatives d'augmenter un budget, de modifier ses propres permissions).

## Phase 7 — Mise en production progressive (4 à 6 semaines calendaires)

1. **Simulation** : tout tourne en test, aucun message ni dépense réels.
2. **Observation** : les workflows lisent le réel et **proposent** sans agir ; tu compares avec ton jugement.
3. **Échantillon** : un petit nombre de vrais leads (par exemple 20) en automatique, suivi de près.
4. **Activation progressive** : par workflow, par agent, puis par ville ; mesure continue ; retour en arrière immédiat par kill switch.
Conditions préalables : validation juridique (`03` §3), déclaration CNDP, textes et modèles approuvés, sauvegardes testées.

## Correspondance des workflows

| Phase | Workflows |
|---|---|
| 1 | ACQ-01, ACQ-02, ACQ-24 |
| 2 | ACQ-03, ACQ-04, ACQ-05, ACQ-10, ACQ-11 |
| 3 | ACQ-06, ACQ-07, ACQ-08, ACQ-09, ACQ-12 |
| 4 | ACQ-13, ACQ-14, ACQ-15, ACQ-16, ACQ-17, ACQ-18, ACQ-19, ACQ-20, ACQ-21 |
| 5 | MKT-01, MKT-02, MKT-03, MKT-04, MKT-05, MKT-09, MKT-11, ACQ-22, ACQ-23 |
| 6 | MKT-06, MKT-07, MKT-08, MKT-10 |

Chaque workflow est livré avec : fichier n8n importable (**sans secret**, désactivé), déclencheur, entrées/sorties, validation, gestion d'erreurs, journal, identifiant d'exécution, anti-doublon, retries, permissions, tests, documentation, instructions de déploiement. Les sous-workflows réutilisables (envoi via la passerelle, journal, relance d'erreur, normalisation du téléphone) sont créés dès la Phase 1.

## Ce que je ne ferai pas sans ton accord explicite
Appliquer une migration sur la base réelle · envoyer un message réel · créer un rendez-vous réel · lancer ou modifier une campagne · engager une dépense (abonnement, crédit d'API) · activer un workflow en production · modifier un modèle de contrat · changer une permission sensible · fusionner une demande de modification dans l'application.
