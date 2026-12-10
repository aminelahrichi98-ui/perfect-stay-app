# Supply Acquisition — 02 · Architecture cible

Date : 10/12/2026 · Phase 0 · Statut : **proposition à valider** (rien n'est développé).
Les points marqués **[D#]** renvoient aux décisions de `00-synthese.md`.

## 1. Principes de conception

1. **L'application Perfect Stay est le cerveau et le tableau de bord.** Données du logement, estimations, scores, droits, validations, journal : tout est chez elle, testé comme le reste du code.
2. **n8n orchestre, il ne décide pas.** Les workflows enchaînent des étapes et appellent l'application ; la logique métier (règles, calculs, scores) reste dans l'application, où elle est testée.
3. **L'IA lit, classe et rédige. Elle ne calcule pas les chiffres et n'exécute rien toute seule.** Chaque réponse d'un modèle est un JSON validé ; c'est le programme qui choisit l'action autorisée.
4. **Un seul point de passage pour toute action sensible** (envoyer un message, dépenser, lancer ou suspendre une campagne) : la **passerelle d'agents** de l'application. Elle applique permissions, budgets, validations, limites et boutons d'arrêt. Aucun agent ni workflow n'a accès direct à la base ni aux clés de dépense.
5. **Tout est idempotent** : répéter un webhook, un workflow ou un envoi ne crée jamais deux leads, deux messages ou deux rendez-vous (clé d'idempotence + contrainte d'unicité en base).
6. **Contenu externe = donnée non fiable.** Un message de prospect, une photo, une page web ne peut jamais donner un ordre à un agent (section 10).
7. **Réutiliser avant de créer** : CRM, logements de prospects, Estimateur, PDF, onboarding, droits, stockage, tests.
8. **Migrations uniquement additives et réversibles**, une par phase, avec sauvegarde avant et script de retour arrière. Aucune donnée existante n'est supprimée ni modifiée.
9. **Dimensionné pour le volume réel** (≈ 180 leads/mois au départ, un closer) mais **sans verrou de croissance** : multi-ville et multi-closer dès le schéma.
10. **Mise en route progressive** : simulation → observation → échantillon → activation (Phase 7). Boutons d'arrêt global, par agent et par workflow dès la Phase 1.

## 2. Vue d'ensemble

```
   PROPRIÉTAIRE                                             CLOSER (Amine, puis d'autres)
   (WhatsApp)                                               (application + Kommo)
        |  ^                                                        ^  |
        v  |                                                        |  v
 +-----------------+      +------------+      +----------------------------------------+
 | WhatsApp        |<---->|   KOMMO    |<---->|        n8n  (orchestration)            |
 | Business (API   |      | contacts,  |      |  ACQ-xx / MKT-xx : relances, retries,  |
 | officielle)     |      | pipeline,  |      |  journal, sous-workflows réutilisables |
 +-----------------+      | boîte de   |      +--------+----------------+--------------+
                          | réception  |               |                |
                          +------------+               |                |
                                                       v                v
  META ADS --leads (webhook signé)--+          +---------------+  +----------------+
  META ADS <--insights / campagnes--+          | Google        |  | Signature      |
                                    |          | Calendar      |  | électronique   |
                                    v          +---------------+  +----------------+
       +-----------------------------------------------------------------------+
       |            APPLICATION PERFECT STAY  (Next.js + Supabase)             |
       |                                                                       |
       |  Écrans : Acquisition Center, Approbations, Monitoring, Rapports CEO  |
       |  PASSERELLE D'AGENTS (API) : missions, permissions, budgets, validations|
       |        limites d'envoi, « ne pas contacter », kill switch, journal    |
       |  Cerveau : Estimateur (existant), scores, analyse de photos, mandats  |
       |  Base : droits (RLS), événements (outbox), journal d'audit, stockage  |
       +--------------------+--------------------------------+-----------------+
                            ^                                |
                            | MCP / API, droits limités      v
                  +-------------------+            Operations (onboarding existant)
                  | HERMES  (Sofia)   |
                  | recherche et      |            Modèles IA (Claude ; transcription
                  | stratégie marketing|           vocale : service à choisir) : appelés
                  +-------------------+            via l'application, coût suivi
```

## 3. Rôle de chaque composant

| Composant | Rôle | Ce qu'il ne fait pas |
|---|---|---|
| **Application** (Next.js, Vercel) | Interface unique du closer et du CEO ; règles métier ; estimateur ; scores ; passerelle d'agents ; centre de validation ; rapports | Ne remplace pas la boîte de réception WhatsApp si Kommo la fournit **[D1]** |
| **Supabase** | Base de données, droits (RLS), stockage privé, événements, planification (`pg_cron`/`pg_net`, déjà utilisés) | Aucune clé « service » n'est donnée aux agents |
| **n8n** | Enchaîne les étapes, attend, relance, réessaie, journalise ; appelle l'application, Kommo, Meta (lecture), Calendar | Ne contient pas de règle métier, ne dépense pas, n'écrit pas dans la base de production hors API |
| **Kommo** | Contacts, pipeline commercial, boîte de réception du closer, prise de relais humaine **[D1]** | N'est pas la source des données de logement, d'estimation ni de score |
| **WhatsApp Business (API officielle)** | Canal de conversation | Aucune automatisation non officielle |
| **Hermes Agent** (Sofia) | Recherche de marché, veille concurrentielle, stratégie, briefs créatifs, analyse de performance | Ne détient aucune clé Meta ; n'a que des outils exposés par la passerelle ; n'écrit pas dans la base ; ne modifie pas ses permissions |
| **Modèles IA** | Compréhension des réponses, extraction, vision, rédaction | Pas d'accès à la base ; appelés par l'application avec limites de jetons et coût enregistré |

## 4. La passerelle d'agents (le garde-fou central)

Une API de l'application (`/api/agents/...`) par laquelle passent **toutes** les actions des agents et des workflows.

- **Identité** : une clé par agent ou workflow (stockée hachée), avec une liste de droits (« scopes »), révocable. Les clés sont dans le coffre de n8n / de Hermes, jamais dans le code.
- **Actions typées** : par exemple `whatsapp.envoyer`, `rdv.proposer_creneaux`, `marketing.suspendre_campagne`, `marketing.changer_budget`, `estimation.generer`. Chaque action a un schéma validé (zod), une clé d'idempotence, un niveau d'autonomie (1, 2 ou 3 : voir cahier des charges §8) et des limites.
- **Contrôles faits côté serveur, à chaque appel**, dans cet ordre : agent actif et pas coupé (kill switch global / agent / workflow) → droit suffisant → limites (budget quotidien, mensuel, par ville, par campagne ; fréquence ; volume minimal de données) → doublon → « ne pas contacter », consentement, fenêtre WhatsApp, plafond de messages par contact → exécution **ou** création d'une demande de validation (niveau 3).
- **Journal** : chaque appel crée une ligne (qui, quoi, pourquoi, résultat, coût) dans `agent_actions` et `journal_audit`.
- **Ordres de mission** (format du cahier des charges §24) : validés par le serveur ; un agent ne peut ni augmenter ses permissions ni en déléguer qu'il n'a pas.
- **Les envois WhatsApp passent obligatoirement par la passerelle** : c'est ce qui garantit qu'un workflow qui boucle ne peut pas inonder un propriétaire (plafond par contact, arrêt dès réponse ou prise de relais humaine, arrêt à « stop »).
- **Les clés qui dépensent de l'argent** (écriture sur le compte publicitaire Meta) restent **uniquement** côté application. Hermes et n8n demandent, l'application décide et exécute.

## 5. Flux de données

### 5.1 Du lead au mandat

```
 Meta (formulaire)
    | webhook signé
    v
 [App] enregistre le lead (idempotent) + consentement + identifiants de campagne/pub/formulaire
    | événement  lead.created  (outbox)
    v
 [n8n ACQ-02] déduplique -> crée/met à jour contact + opportunité dans Kommo  --> [App] lien Kommo
    |
    v
 [n8n ACQ-03] consentement OK ? --non--> file « à revoir » (aucun message)
    | oui
    v   (passerelle : « ne pas contacter », plafond, modèle approuvé)
 Premier message WhatsApp (modèle approuvé)
    |
    v  réponses du propriétaire (webhooks Kommo)
 [n8n ACQ-04] -> [App /ia/interpreter] JSON {langue, intention, champs, besoin_humain}
    | l'application met à jour le dossier ; la machine à états choisit la question suivante
    v
 Photos / vidéos reçues -> [ACQ-05] stockage privé, miniature, doublon -> [ACQ-06] analyse vision
    |
    v  dossier suffisamment complet ?
 [ACQ-07] estimation automatique (calcul déterministe de l'Estimateur) -> brouillon + PDF
 [ACQ-08/09] Property Potential, Closing Readiness, Confidence (déterministes, versionnés)
    |
    v
 Acquisition Center : « Prêt pour revue commerciale »  <-- notification au closer
    | le closer sélectionne
    v
 [ACQ-13/14] créneaux -> accord du propriétaire -> Google Calendar -> [ACQ-15] briefing
    | appel / visite / négociation (humain)
    v
 [ACQ-16/17] note vocale -> transcription -> extraction -> proposition de mise à jour (validée par le closer)
    v
 [ACQ-18/19/20] mandat (modèle validé) -> validation interne -> signature électronique -> relances
    v
 [ACQ-21] mandat signé -> App : fiche logement + onboarding (existant) + événement vers Operations
    v
 [ACQ-22] attribution : campagne -> lead -> rendez-vous -> mandat -> logement activé -> Sofia
```

### 5.2 Boucle marketing

```
 Meta Marketing API (lecture)  -->  [n8n MKT-01] métriques par jour  -->  App (marketing_metriques_jour)
 App (leads, rendez-vous, mandats, logements actifs) --> [MKT-02] croisement : coût par lead qualifié / mandat
 [MKT-03] campagnes déficitaires (seuils + volume minimal)     [MKT-04] veille concurrentielle (Hermes)
 Sofia (Hermes) : analyse, hypothèses, briefs créatifs  -----> App : missions, brouillons, demandes de validation
 Closer / CEO valide  ---> passerelle ---> [MKT-06/07] préparation et lancement  ---> Meta
 Dépassement de seuil ---> passerelle ---> [MKT-08] suspension automatique (niveau 2, limites configurées)
```

### 5.3 Événements entre pôles
La transmission à Operations, les futures demandes d'expansion (« Strategic Development ») et les validations passent par la table d'événements (section 9). Les pôles futurs s'y abonnent sans modifier Supply Acquisition.

## 6. Machine à états du chatbot

États : `nouveau` → `consentement_verifie` → `premier_contact_envoye` → `attente_reponse` → `qualification_proprietaire` → `qualification_logement` → `demande_medias` → `medias_recus` → `dossier_complet` → `transmis_closer`.
États latéraux : `reprise_humaine` (le bot se tait), `ne_pas_contacter` (définitif), `sans_reponse`, `besoin_humain` (question ou objection hors base), `clos`.

Règles :
- Le modèle IA **interprète** (langue, intention, valeurs extraites, besoin d'un humain) et renvoie un JSON ; il **ne décide pas** de l'action. L'action suivante est choisie par la machine à états.
- Les réponses sont composées à partir de **modèles approuvés** et de **passages de la base de connaissances** cités ; sans source, le bot n'invente pas : il passe en `besoin_humain`.
- Une information déjà connue et fiable n'est jamais redemandée ; les questions sont posées par petits groupes, adaptées à l'engagement.
- Arrêt immédiat des relances si le prospect répond, écrit « stop » (ou équivalent en français, anglais, arabe, darija), ou si un humain reprend la conversation.
- **Aucune estimation n'est envoyée automatiquement** ; aucun rendez-vous physique n'est promis avant la décision du closer.
- Langues : français, anglais, arabe ; **darija en mode assisté** au début (le bot propose, un humain valide) tant que sa fiabilité n'est pas mesurée **[D8]**.

## 7. Scores (calcul déterministe, auditable)

- Chaque critère reçoit une note de 0 à 100 par **règles explicites** (seuils écrits en configuration). L'IA peut fournir des observations de départ (par exemple l'état apparent d'après les photos), jamais la note finale.
- **Property Potential Score** : revenus 30 %, emplacement 20 %, qualité et mobilier 20 %, marge 15 %, demande corporate 10 %, facilité de gestion 5 % (modifiable).
- **Closing Readiness Score** : motivation 25 %, disponibilité 25 %, intérêt courte durée 20 %, réactivité 15 %, attentes financières 15 % (modifiable). Ce n'est pas une probabilité de signature.
- **Confidence Score** : complétude, qualité des photos, fraîcheur des données de marché, comparables disponibles, fiabilité des sources, cohérence des réponses.
- **Donnée manquante ≠ zéro** : le critère est exclu, les poids restants sont recalculés, et la **confiance baisse**. Un dossier incomplet est affiché « incomplet », pas « mauvais ».
- Matrice de priorisation en 4 cases + « informations insuffisantes » ; le closer décide toujours.
- Chaque score enregistre la **version de la configuration** utilisée, ses entrées et son détail. Les résultats réels (signature, revenus à 30 et 90 jours, résiliation) sont comparés aux scores pour **proposer** des ajustements ; aucun poids ne change sans validation.

## 8. Modèle de données cible

Conventions du projet respectées : noms en français, `uuid`, `created_at`, droits par module, scripts relançables. Environ 35 à 40 nouvelles tables, **créées phase par phase** seulement quand elles servent.

| Entité du cahier des charges | Décision | Table(s) |
|---|---|---|
| owners, contacts, leads | **Réutiliser** `crm_leads` (le propriétaire est le contact) ; ajouter langue, consentement, « ne pas contacter », identifiants Kommo / Meta | `crm_leads` (+ colonnes) |
| properties | **Réutiliser** `crm_biens` (plusieurs par propriétaire) ; ajouter les champs de qualification manquants | `crm_biens` (+ colonnes) |
| opportunities | **Créer** : une opportunité par logement | `acq_opportunites` |
| lead_sources, lead_consents | Créer la preuve de consentement (texte, date, source) ; la source reste dans `crm_leads` | `acq_consentements` |
| conversations, messages, qualification_sessions | Créer (texte copié pour l'analyse et l'audit ; la boîte de réception reste dans Kommo si D1 = A) | `acq_conversations`, `acq_messages` |
| media_assets, property_analyses | Créer (stockage privé `acquisition`) | `acq_medias`, `acq_analyses` |
| market_data, revenue_estimates | **Réutiliser** `marche_*` et `estimations` ; ajouter l'origine « automatique », le CA Perfect Stay et la contribution | `estimations` (+ colonnes) |
| property_scores, closing_scores | Créer, avec configuration versionnée | `acq_scores`, `acq_config_scores` |
| appointments | Créer | `acq_rendez_vous`, `closers_agendas` |
| commercial_notes, followup_tasks | Notes : `acq_notes` ; tâches : **réutiliser** `taches` ; relances : créer | `acq_notes`, `acq_sequences_relance`, `acq_relances` |
| commercial_offers | Créer | `acq_offres` |
| management_contracts, contract_signatures | Créer (modèles validés, versions, preuve de signature) | `acq_mandats`, `acq_mandat_versions`, `acq_signatures` |
| onboarding_handovers | Créer l'événement ; **réutiliser** l'onboarding existant | `acq_transmissions` |
| Base de connaissances, objections | Créer (versionnées, validées par un humain) | `acq_connaissances`, `acq_objections` |
| marketing_campaigns / adsets / ads | Créer (identifiants Meta conservés) | `marketing_campagnes`, `marketing_ensembles`, `marketing_annonces` |
| marketing_creatives | **Réutiliser** `ci_creatives`, `ci_angles` | existant |
| marketing_metrics, budgets, attribution_events, experiments, optimization_rules | Créer ; seuils existants de `ci_reglages` repris | `marketing_metriques_jour`, `marketing_budgets`, `marketing_attributions`, `marketing_experiences`, `marketing_regles` |
| ai_agents, agent_skills, agent_tasks/runs/actions/permissions/events | Créer | `agents`, `agent_competences`, `agent_missions`, `agent_executions`, `agent_actions`, `agent_permissions`, `agent_cles`, `agent_controles` |
| workflow_runs, approval_requests, audit_logs, error_logs, notifications, integration_connections | Créer (aucun secret en base : seulement l'état des connexions) | `workflow_executions`, `approbations`, `journal_audit`, `erreurs`, `notifications`, `integrations` |
| Villes | Créer ; relier progressivement (les tables existantes gardent leur texte) | `villes` |
| Événements | Créer (voir 9) | `evenements` |

Exigences appliquées partout : clés étrangères explicites, contraintes de contrôle, index, droits par module, historique et version pour les éléments sensibles (scores, mandats, base de connaissances), journalisation des modifications sensibles, durée de conservation par type de donnée **[à valider juridiquement]**.

## 9. Événements fiables (« outbox »)

Les événements du cahier des charges (`lead.created`, `lead.qualified`, `lead.opted_out`, `property.media_received`, `estimate.generated`, `opportunity.selected`, `appointment.confirmed`, `contract.signed`, `onboarding.requested`, `marketing.conversion_recorded`, `agent.approval_required`, `workflow.failed`, etc.) sont écrits **dans la même transaction que le changement de données**, dans la table `evenements` (identifiant, type, charge utile, clé d'idempotence, statut, tentatives, prochaine tentative).
Un expéditeur planifié (Supabase `pg_cron` + `pg_net`, déjà utilisés par l'application) les envoie à n8n par webhook **signé** ; les échecs sont réessayés avec délai croissant, puis mis de côté (« file des échecs ») avec alerte. Chaque consommateur ignore un identifiant déjà traité. Aucun nouveau service d'infrastructure.

## 10. Sécurité

- **Prompt injection** : le texte d'un prospect, d'un e-mail, d'un site, d'une image est analysé dans un appel à **sortie contrainte** (JSON validé, aucun outil connecté). Le résultat ne peut que renseigner des champs ; il ne peut pas choisir une action, appeler une API, lire un secret ou changer une règle. Test dédié (scénario n° 36).
- **Moindre privilège** : clés séparées par agent et par workflow ; clés de dépense uniquement dans l'application ; rôles de base de données distincts ; aucun accès direct des modèles à la production.
- **Webhooks** : signature vérifiée (déjà le cas pour Meta), horodatage et protection contre le rejeu, limitation de débit.
- **Secrets** : jamais dans le code ni dans les fichiers exportés de n8n ; variables d'environnement et coffres ; rotation documentée.
- **Séparation des environnements** : un projet Supabase « test » (gratuit) pour tout ce qui envoie des messages ou dépense, avec comptes de test, WhatsApp sandbox et mocks. Aucun message réel, rendez-vous réel ou dépense réelle en test **[D4]**.
- **Données personnelles** : voir `03` (CNDP, consentement, transferts, conservation). Rien n'est déclaré « conforme » sans validation juridique.
- **Arrêts d'urgence** : global, par agent, par workflow ; testés (scénario n° 37).

## 11. Synchronisation Kommo ↔ Perfect Stay

> Hypothèse de départ : option A de la décision D1 (Kommo devant, application derrière), à confirmer par le test technique décrit dans `04-roadmap.md` (Étape 0, « Test technique Kommo »).

### 11.1 Qui est la source de vérité de chaque donnée

| Donnée | Source de référence | Copie / lecture |
|---|---|---|
| Identité du contact, téléphone, e-mail | **Kommo** (modifiable aussi depuis l'application → écrit dans Kommo) | copie dans `crm_leads` |
| Étape du pipeline commercial | **Kommo** | miroir dans l'application ; les 7 étapes actuelles deviennent des « macro-étapes » calculées |
| Conversations WhatsApp | **Kommo** (boîte de réception) | texte copié dans `acq_messages` pour l'analyse IA et l'audit |
| Informations détaillées du logement | **Application** (`crm_biens`) | Kommo reçoit un résumé en champs personnalisés |
| Photos et vidéos | **Application** (stockage privé) | lien dans Kommo |
| Données de marché, estimations, scores | **Application** | lien et score dans Kommo |
| Rendez-vous | **Google Calendar** | miroir application + tâche Kommo |
| Mandats, documents | **Application** | lien dans Kommo |
| Campagnes, métriques publicitaires | **Meta** | lecture dans l'application |
| Permissions des agents, missions, validations | **Application** | — |
| « Ne pas contacter », consentement | **Application** (registre unique, **prioritaire**) | indicateur poussé dans Kommo |

### 11.2 Règles de synchronisation
1. **Un seul écrivain par champ.** L'écrivain est celui de la colonne « Source de référence ».
2. **Pas de boucle** : chaque écriture porte une marque d'origine (`origine = app | kommo | n8n`) et un numéro de version ; un événement dont l'origine est le système qui le reçoit est ignoré ; l'application attend la confirmation du webhook Kommo avant de considérer un changement d'étape comme appliqué.
3. **Identifiants externes** (id contact et id affaire Kommo, id lead Meta) stockés des deux côtés ; recherche par identifiant, jamais par nom.
4. **Conflit** : la source de référence gagne ; l'écart est journalisé et visible dans l'écran de monitoring.
5. **Limite d'appels Kommo** (7 par seconde d'après la documentation Kommo) : file d'attente et lots dans n8n.
6. **Rattrapage nocturne** : comparaison application ↔ Kommo, correction des écarts, rapport.
7. **Deux sources de leads = doublons** : si Kommo a l'intégration native « Facebook Lead Ads » activée, elle est **désactivée** ; seule l'application reçoit les leads Meta (déjà en place, signée, anti-doublon) puis les pousse dans Kommo.

### 11.3 Correspondance des étapes (brouillon, à figer en Phase 1)
Les 18 étapes du cahier des charges sont l'étape « fine » (dans Kommo). Les 7 étapes actuelles (`nouveau`, `appele`, `rdv`, `estimation`, `proposition`, `signe`, `perdu`) alimentent le tableau de bord, l'Estimateur et le suivi : elles deviennent des **macro-étapes calculées**.

| Étapes fines | Macro-étape (existante) |
|---|---|
| 1 à 8 (nouveau lead … prêt pour revue), sans réponse, à maturer | `nouveau` |
| 9-10 (sélectionné, appel à réaliser) | `nouveau` ; passe à `appele` dès qu'un appel est enregistré |
| 11-12 (rendez-vous programmé, réalisé) | `rdv` |
| Estimation envoyée au propriétaire (événement existant) | `estimation` |
| 13-14 (négociation, proposition), 15 (mandat envoyé) | `proposition` |
| 16-18 (mandat signé, transmis, logement activé) | `signe` |
| Perdu, désinscrit | `perdu` (motif conservé) |
| Non prioritaire | reste dans l'étape courante avec l'indicateur « écarté » (**réversible**) |

Règle de non-régression : avant la Phase 1, chaque indicateur existant qui utilise ces étapes (tableau de bord, Marketing, Estimateur > Suivi) est relu et testé ; **aucun indicateur ne doit changer de sens**.

### 11.4 Propriétaire de plusieurs logements
Un contact Kommo, **une affaire par logement**. Dans l'application : un `crm_leads` (le propriétaire), plusieurs `crm_biens`, une `acq_opportunites` par logement. L'étape « propriétaire » affichée est celle de l'opportunité la plus avancée. Deux logements ne sont **jamais** fusionnés automatiquement.

## 12. Multi-ville et évolution
`villes` (code, nom, pays, fuseau, actif) ; les campagnes, missions, budgets, données de marché et opportunités portent une ville. Rien n'est codé en dur pour Casablanca ou Marrakech. Plusieurs closers : agenda, assignation et statistiques par closer dès le schéma.

## 13. Retour arrière, sauvegardes, déploiement
- Une migration par phase (`0020…`), **additive seulement** (créations de tables et colonnes), avec un script de retour arrière documenté.
- Sauvegarde de la base avant chaque application ; vérification de la restauration au moins une fois.
- Nouveaux écrans derrière le droit du module : rien n'apparaît tant qu'il n'est pas accordé.
- Les workflows n8n sont livrés **désactivés** ; l'activation est un acte distinct, journalisé, d'abord en mode simulation puis observation (Phase 7).

## 14. Décisions d'architecture (journal)

| # | Décision | Alternative écartée | Raison |
|---|---|---|---|
| ADR-1 | Logique métier dans l'application, orchestration dans n8n | Tout dans n8n | Tests, versions, relecture ; un workflow n8n ne se teste pas comme du code |
| ADR-2 | Passerelle d'agents unique pour les actions sensibles | Agents appelant directement Meta / WhatsApp | Budgets, doublons, « ne pas contacter », kill switch appliqués au même endroit |
| ADR-3 | Calculs déterministes ; IA pour lire / classer / rédiger | Scores donnés par l'IA | Auditable, reproductible, pas de chiffre inventé |
| ADR-4 | Événements dans la base (outbox) + `pg_cron`/`pg_net` | File externe (Redis, SQS…) | Déjà disponible, aucune infrastructure à maintenir pour un non-développeur |
| ADR-5 | Réutiliser `crm_leads`, `crm_biens`, `estimations`, `marche_*` | Nouvelles tables « owners / properties » | Aucune rupture, aucune donnée à migrer |
| ADR-6 | Hermes ajouté **après** les workflows de mesure et de reporting | Hermes dès la Phase 1 | Un agent n'a de valeur que sur des données déjà fiables ; limite le risque et la maintenance |
| ADR-7 | Un seul récepteur des leads Meta : l'application | Double réception application + Kommo | Évite les doublons ; attribution complète |
| ADR-8 | Propriété du canal WhatsApp **à décider** (D1/D2) après un test de 2 jours | Choisir sur documentation seule | Les échanges bot ↔ Kommo ont des limites réelles (voir `03`) |
