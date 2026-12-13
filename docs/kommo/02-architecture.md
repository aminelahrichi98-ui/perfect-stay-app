# Intégration Kommo × Perfect Stay — 02 · Architecture cible

Date : 13/12/2026 · Phase 0 · Statut : **proposition à valider** (rien n'est développé). Les points **[D#]** renvoient aux décisions de `00-synthese.md`.

## 1. Principes

1. **Kommo = source de vérité commerciale** (leads, contacts, qualification, conversations, tâches, pipeline, attribution). **Perfect Stay = source de vérité** de l'estimation, des visites, de l'onboarding et du pilotage.
2. **Une seule intégration directe**, dans l'application (API + webhooks de Kommo). Ni n8n, ni Make, ni abonnement intermédiaire.
3. **Un webhook n'est qu'un déclencheur** : jamais fiable pour décider. L'application **relit toujours le lead dans l'API Kommo authentifiée**, puis applique ses règles.
4. **Rien n'est dupliqué** : pas de second moteur d'attribution (Round Robin reste dans Kommo), pas de second moteur SLA, pas de copie des conversations WhatsApp, pas de second CRM (on enrichit `crm_leads`).
5. **Tout est idempotent** (clés d'unicité en base, opérations rejouables) et **tout est journalisé** (sans secret ni donnée inutile).
6. **Sécurité en profondeur** : les droits sont vérifiés dans l'interface, dans chaque action serveur, dans la base (règles RLS) et dans chaque téléchargement. Les identifiants Kommo « administrateur » ne servent jamais à contourner les droits d'un utilisateur.
7. **Aucune donnée existante supprimée ni modifiée** ; migrations additives, relançables, avec retour arrière documenté.

## 2. Vue d'ensemble

```
   META ADS (formulaires)                                       SDR / CLOSER / CEO
        |                                                      (Kommo au quotidien)
        v                                                             |
 +--------------------------------+   webhooks (déclencheurs)  +--------------------------+
 |             KOMMO              | -------------------------> |  PERFECT STAY (Next.js)  |
 | leads, contacts, WhatsApp,     |                            |                          |
 | Round Robin, tâches, pipeline  | <------------------------- |  /api/kommo/webhook/...  |
 | (Salesbots PS-01 … PS-13)      |   API v4 : relecture +     |   -> boîte d'événements  |
 +--------------------------------+   écritures limitées       |   -> relecture API       |
        ^                                                       |   -> règles métier       |
        |  fichiers, champs, notes, tâches                      |   -> CRM, Estimateur,    |
        +------------------------------------------------------+|      Visites, Onboarding |
                                                                |   -> supervision CEO     |
 GOOGLE CALENDAR <-- disponibilités (free/busy), événements --> |                          |
                                                                +--------------------------+
                                                                  Supabase : données, droits (RLS),
                                                                  stockage privé, tâches planifiées
```

## 3. Source de vérité, champ par champ

| Donnée | Référence | Sens de la synchronisation |
|---|---|---|
| Contact (nom, téléphone, e-mail, langue, décideur) | **Kommo** | Kommo → application (le téléphone est normalisé en E.164, la valeur d'origine conservée) |
| Logement (quartier, type, surface, ameublement, résidence, adresse, étage, équipements) | **Kommo** (saisi par le SDR) | Kommo → `crm_biens` |
| Qualification (loyer actuel / attendu, disponibilité, motivation, autorisation courte durée, notes) | **Kommo** | Kommo → application |
| Photos | **Kommo / WhatsApp** | Consultées à la demande (voir §6.4) ; pas de recopie par défaut |
| Validation du logement (statut, notes, date) | **Kommo** (décision du CEO) | Kommo → application, **auteur vérifié** (§4.4) |
| Étape du pipeline, motif de perte, tâches, responsable (SDR, closer) | **Kommo** | Kommo → application |
| Attribution publicitaire (campagne, formulaire…) | **Kommo**, si réellement présente | Kommo → application ; jamais inventée |
| **Estimation** (statut, identifiant, version, dates, document) | **Application** | Application → Kommo (champs + fichier + note) |
| Envoi de l'estimation | **Application** (action explicite) ou champ Kommo, **transition contrôlée** | voir §7.4 [D6] |
| **Visite** (date, statut, closer, adresse confirmée, identifiant, événement calendrier) | **Application** | Application → Kommo. Une modification faite directement dans Kommo est **rapprochée** du calendrier (§8.6), pas écrasée aveuglément |
| Contrat (statut, mandat signé, date de signature) | **Kommo** (le closer les renseigne) | Kommo → application ; le mandat est copié dans le stockage privé à la signature |
| Fiche propriétaire, logement, onboarding | **Application** | Création automatique à « Closed Won » (§9) ; liens vers Kommo conservés |
| Utilisateurs (SDR, closer) | **Les deux, reliés par une table de correspondance** | Jamais par le nom (§5.3) |

Aucune règle « le dernier qui écrit gagne » sur une donnée sensible : en cas de désaccord non résolu, les deux valeurs sont conservées dans un journal et le CEO tranche (§6.6).

## 4. Authentification et sécurité Kommo

### 4.1 Méthode retenue [D1]
**Intégration privée avec jeton longue durée** (Kommo : 1 jour à 5 ans, créé par un administrateur, affiché une seule fois, révocable ; pas de jeton de rafraîchissement). Raisons : un seul compte Kommo, aucune course entre instances serveur pour renouveler un jeton, rien à renouveler toutes les 24 h. Durée conseillée : 1 an, avec **alerte 30 jours avant l'expiration**.
L'authentification OAuth 2.0 complète (code valable 20 min, jeton d'accès 24 h, jeton de rafraîchissement 3 mois renouvelé à chaque usage) reste possible plus tard derrière la même interface interne ; elle n'est pas nécessaire ici.

### 4.2 Stockage et exposition
- Le jeton est saisi **une fois** dans `Paramètres > Intégrations > Kommo` (jamais dans une conversation), **chiffré (AES-256-GCM)** avec une clé d'application (`KOMMO_CHIFFREMENT_CLE`, variable Vercel) et rangé dans une table inaccessible aux utilisateurs (règles de sécurité sans accès « authenticated » ; lecture par le serveur uniquement).
- Jamais renvoyé au navigateur, jamais écrit dans les journaux (les erreurs sont filtrées), jamais dans l'adresse d'une requête.
- Rotation : on saisit un nouveau jeton, l'ancien est écrasé, l'événement est audité. Révocation : bouton « Déconnecter » (efface le jeton et suspend la synchronisation) + révocation côté Kommo.
- Permissions : le jeton hérite des droits de l'administrateur qui l'a créé ; les **portées** de l'intégration (leads, contacts, tâches, notes, fichiers) sont limitées au nécessaire.

### 4.3 Protection de la réception des webhooks
La documentation Kommo consultée ne décrit **pas de signature** pour les webhooks généraux (seulement pour les webhooks de messagerie). Mesures compensatoires :
1. adresse de réception **secrète et non devinable** (jeton aléatoire dans l'URL, comparé en temps constant, renouvelable) ;
2. vérification de `account[id]` et du sous-domaine du compte ;
3. validation stricte du format, taille maximale, limitation de débit ;
4. **le contenu du webhook n'est jamais utilisé pour agir** : seul l'identifiant du lead est retenu ; l'état réel est relu via l'API authentifiée ;
5. réponse 2xx immédiate (Kommo n'est pas garanti de rejouer un webhook raté : une file persistante et une réconciliation couvrent les pertes).

### 4.4 Contrôle de l'auteur de la validation
Le logement n'est « Validé » que si le champ « Property Approval » a été passé à *Validé* **par un utilisateur Kommo relié à un valideur autorisé** (le CEO, ou un utilisateur explicitement autorisé dans `Paramètres`). L'application le contrôle via le journal d'événements de Kommo (changements de valeur de champ, avec leur auteur — à valider par un test réel en Phase 1). Si l'auteur ne peut pas être établi de façon fiable, **repli** : l'opportunité arrive « à confirmer » et le CEO la confirme en un clic dans l'application.
Cela empêche un SDR de s'auto-valider un logement en modifiant le champ dans Kommo.

## 5. Mappings dynamiques

Tout est lu dans Kommo (pipelines, statuts, utilisateurs, champs, options de listes, motifs de perte) et rangé dans des tables de correspondance ; **aucun identifiant n'est codé en dur**. Les opérations utilisent les identifiants techniques, jamais les libellés.

### 5.1 Champs
Proposition [D5] : l'application sait **créer les champs personnalisés manquants** dans Kommo (API réservée à un administrateur), avec un **code symbolique** stable (par exemple `PS_PROPERTY_APPROVAL`) : bouton « Préparer les champs » en **mode simulation d'abord** (liste de ce qui serait créé), puis création après validation du CEO. Les champs déjà créés à la main peuvent être associés dans l'écran de mapping.
Écran de mapping : champ Kommo ↔ champ de l'application, avec contrôle de type (liste, nombre, date, fichier…). **Alerte** si un champ est supprimé, renommé ou d'un type devenu incompatible ; la synchronisation concernée est suspendue pour ce champ et le CEO est averti.

### 5.2 Statuts
Les 7 statuts du pipeline *Perfect Stay — Property Acquisition* sont associés à des **clés internes** ; « Closed Won » et « Closed Lost » sont les statuts système de Kommo (identifiants 142 et 143). L'étape historique du CRM (`nouveau, appele, rdv, estimation, proposition, signe, perdu`) devient une **valeur calculée** pour que les indicateurs existants gardent leur sens :

| Situation d'une opportunité synchronisée | Étape historique du CRM |
|---|---|
| Estimation & Appointment, estimation non envoyée | `appele` |
| Estimation & Appointment, estimation envoyée | `estimation` |
| Visite confirmée (Estimation & Appointment ou Closing) | `rdv` |
| Closing, mandat envoyé | `proposition` |
| Closed Won | `signe` |
| Closed Lost | `perdu` |

Aucune étape commerciale supplémentaire n'est créée dans Kommo ni dans l'application.

### 5.3 Utilisateurs
Table de correspondance **utilisateur Perfect Stay ↔ utilisateur Kommo** (identifiants, rôle commercial, équipe, actif). Le CEO l'édite dans les paramètres ; les utilisateurs Kommo sont proposés depuis l'API (jamais d'association par nom). Un départ ou une désactivation ne supprime rien : l'attribution historique est conservée pour les performances et commissions. Une réattribution d'opportunité garde la trace de l'attribution d'origine.

## 6. Synchronisation Kommo → application

### 6.1 Réception
```
webhook Kommo --> /api/kommo/webhook/<jeton secret>
   1. jeton secret OK ? compte attendu ? format valide ?      (sinon 401/400, journal)
   2. enregistrer l'événement : type, identifiant du lead / contact, clé de dédoublonnage   (boîte d'événements persistante)
   3. répondre 200 tout de suite
   4. traitement juste après la réponse (fonction « after » de Next.js) + filet de sécurité : reprise planifiée
traitement : relire le lead + ses contacts (API) -> règles d'éligibilité -> créer / mettre à jour -> journal
```
Reprise des échecs : nouvelle tentative avec délais croissants (exponential backoff), gestion des 401/403 (jeton refusé → intégration suspendue + alerte), 429 (attente), erreurs réseau et 5xx ; file des échecs visible et relançable par le CEO.
Cadence : le cadencement utilise `pg_cron` + `pg_net` de Supabase, **déjà en place** pour la synchronisation iCal (fréquence libre, gratuit), plutôt que les tâches quotidiennes de Vercel. Limite Kommo : 7 requêtes par seconde (par adresse IP) → petite file, lots de 250 au plus.

### 6.2 Éligibilité et création de l'opportunité
Une opportunité est créée dans l'application seulement si **toutes** ces conditions sont vérifiées sur l'état relu dans Kommo :
- compte Kommo = compte configuré, pipeline = pipeline choisi ;
- étape *Estimation & Appointment* (ou *Closing* / *Closed Won* pour l'import historique contrôlé) ;
- *Property Approval = Validé*, décision prise par un valideur autorisé (§4.4) ;
- aucune opportunité déjà liée à ce `Kommo Account ID + Kommo Lead ID`.
Un lead qui ne remplit pas ces conditions **n'entre pas** dans le CRM de l'application (seul un stockage analytique minimal est tenu, §11).
Création : propriétaire (§6.3), `crm_leads` (identifiants Kommo, SDR / closer, étape calculée), `crm_biens`, données de qualification, journal. Un prospect synchronisé **n'est pas** un propriétaire sous mandat et ne crée **aucun logement** actif.

### 6.3 Doublons et idempotence
- Unicité technique : **`(Kommo Account ID, Kommo Lead ID)`** pour les opportunités, **`(Kommo Account ID, Kommo Contact ID)`** pour les contacts (contraintes de base, pas seulement du code).
- Un propriétaire peut avoir plusieurs logements : **un contact Kommo ↔ une fiche `proprietaires` ↔ plusieurs opportunités** (une par lead Kommo). Un même numéro de téléphone **ne fusionne jamais** deux logements.
- Rapprochement métier (téléphone normalisé, e-mail, adresse, résidence, quartier, typologie) : uniquement des **suggestions** dans un écran « Doublons possibles » réservé au CEO.
- Un webhook reçu deux fois, ou dans le désordre : sans effet supplémentaire. On n'applique un état que s'il est **plus récent** (`updated_at` de Kommo) que celui déjà appliqué ; l'état final est celui de Kommo.
- Création de l'estimation, de la visite, de l'onboarding : chacune protégée par une clé d'unicité (une visite active par opportunité ; un onboarding par mandat).

### 6.4 Photos
Kommo permet de lire les messages d'une conversation (liens de pièces jointes) par l'API de conversations ; **l'accès aux médias WhatsApp natifs avec notre jeton, et la durée de vie des liens, ne sont pas confirmés** : test en Phase 1.
Si c'est possible : affichage à la demande dans la fiche (relayé par le serveur, droits vérifiés, sans copie). Sinon : bouton « Ouvrir dans Kommo » (lien direct vers la fiche du lead). Aucune seconde importation manuelle.

### 6.5 Retrait de validation / retour en Qualification
L'opportunité est **suspendue** (indicateur), l'historique est conservé, l'estimation et la réservation sont bloquées (côté serveur), le statut est mis à jour. Rien n'est supprimé.

### 6.6 Boucles, conflits, réconciliation
- **Pas de boucle** : l'application n'écrit dans Kommo que les champs qu'elle possède ; chaque écriture a un identifiant d'opération et la valeur écrite est mémorisée ; un webhook qui ne fait que refléter cette écriture est reconnu et ignoré (comparaison des valeurs, horodatage).
- **Conflits** (ex. horaire de visite modifié dans Kommo) : les deux valeurs sont journalisées, l'administrateur est notifié et tranche ; pour les visites, la valeur Kommo est rapprochée du calendrier (§8.6).
- **Réconciliation périodique** (fréquence configurable, quotidienne par défaut) : relecture des leads modifiés depuis la dernière passe (filtre de date de l'API) et du journal d'événements Kommo pour rattraper les webhooks manqués ; détection des opportunités désynchronisées, statuts incohérents, documents manquants, visites désynchronisées, **mandats signés non transmis aux opérations**. Elle respecte la limite de 7 requêtes par seconde et propose un mode **simulation** avant toute correction en masse.

## 7. Estimateur

### 7.1 Sélection et préremplissage
Le sélecteur de prospect existant (recherche par nom, téléphone, quartier, identifiant) est conservé et **limité aux opportunités de l'utilisateur** (règle de base). Le logement (`crm_biens`) alimente déjà le parcours : nom, coordonnées, quartier, typologie, chambres, surface, équipements, loyer actuel. Aucune ressaisie.

### 7.2 Données de marché
Inchangé : correspondance stricte, alerte et blocage si aucune donnée ; jamais de quartier voisin sans confirmation ; sources et dates conservées. La vérification de la définition des revenus PriceLabs (frais de plateforme, ménage, taxes) est déjà un contrôle de l'Estimateur v2 (`base_plateforme_incluse`, etc.) : **conservé tel quel, aucune formule modifiée**.

### 7.3 Génération du PDF [D4]
Aujourd'hui le document est une page à imprimer. Pour obtenir un **vrai fichier** conservé, versionné et synchronisable, deux options :
- **A (recommandée)** : rendre la page existante en PDF **côté serveur** avec un navigateur sans interface (Chromium) : résultat identique à ce que vous validez déjà, une seule mise en page à maintenir. Risque : poids et démarrage de la fonction serveur → **test de faisabilité en début de Phase 3**.
- **B (repli)** : redessiner le document avec `pdf-lib` (comme les factures) : fiable et léger, mais deux mises en page à maintenir et un travail de finition important.
Le fichier est rangé dans le stockage privé (version, date, auteur) ; les anciennes versions restent accessibles.

### 7.4 Écriture dans Kommo
À la validation d'une estimation : *Estimation Status = Générée*, identifiant, date, version, puis le **PDF en pièce jointe native** (API Files de Kommo : session d'envoi, envoi par parties, rattachement au lead, puis note), à défaut un **lien sécurisé** (accès authentifié ou lien temporaire signé, jamais public) dans une note. Le flux complet de l'API Files est à vérifier en conditions réelles (Phase 1).
*Envoyée* : l'envoi réel se fait par le SDR dans WhatsApp (Kommo). L'application ne peut pas le détecter. **Proposition [D6]** : l'application reste la référence du statut ; *Envoyée* est posé soit par le bouton existant « Marquer comme envoyée » (déclaratif), soit par le champ Kommo modifié par le SDR ; dans les deux cas la transition ne va que de *Générée* vers *Envoyée*, avec la date réelle déclarée, et est tracée comme **déclarative** (pas une preuve d'envoi).

## 8. Réservation des visites

### 8.1 Données (nouvelles tables)
`parametres_visites` (durée 30 min, déplacement 30 min, délai minimum 12 h, 6 visites maximum par jour et par closer, fuseau — tout modifiable par le CEO), `closers_disponibilites` (plages récurrentes), `closers_indisponibilites` (congés, exceptions), `visites` (opportunité, closer, début, fin, adresse confirmée, statut, accord du propriétaire, identifiants calendrier et Kommo), `visites_historique`.
Statuts : non programmée, confirmée, réalisée, annulée, reportée, no-show.

### 8.2 Réservation atomique
Une **fonction de base de données** unique effectue toutes les vérifications dans une transaction avec verrou par closer et par jour : validation du logement, estimation envoyée, adresse, opportunité active, droits du SDR sur **ce** dossier, délai de 12 h, durée, **déplacement** (la plage réservée d'une visite va de son début à sa fin + 30 min : deux visites ne peuvent pas se chevaucher), plafond de 6 visites, créneau libre, accord du propriétaire. Une **contrainte d'exclusion** de la base garantit qu'aucune double réservation n'est possible, même en cas de réservations simultanées de deux SDR.
Les conditions sont vérifiées **côté serveur** ; l'interface ne fait que les expliquer.

### 8.3 Google Calendar
Calendrier professionnel dédié « Perfect Stay — Property Visits ». Disponibilités du closer : plages récurrentes saisies dans l'application, **croisées avec ses événements existants uniquement sous forme « occupé / libre »** (API free/busy de Google : le SDR ne voit jamais le contenu des événements personnels).
Accès Google : **compte de service** + calendrier dédié partagé avec lui (pas d'accès par utilisateur, aucun consentement à renouveler) ; l'invitation du closer se fait en lui partageant le calendrier dédié (un compte de service ne peut pas inviter d'invités sans délégation de domaine, ce qui suppose Google Workspace — à confirmer, question Q5). Alternative : consentement OAuth du closer.

### 8.4 Échecs partiels
Ordre : (1) réservation en base (créneau **tenu**, statut « en cours de finalisation ») ; (2) événement Google Calendar ; (3) écriture dans Kommo. La visite n'est affichée « **Confirmée** » que lorsque les deux synchronisations essentielles ont réussi ; sinon « À finaliser » avec reprise automatique et alerte ; le créneau reste tenu pour éviter une double réservation.

### 8.5 Rappels
Rappel propriétaire à J-1, rappel closer à H-2, tâche de compte rendu après la visite : **tâches dans Kommo** (qui reste responsable des tâches commerciales) ; aucun message WhatsApp automatique (modèles Meta non disponibles dans cette version). L'application ne crée une tâche que si une tâche équivalente n'existe pas déjà (identifiant d'opération + vérification).

### 8.6 Modifications faites dans Kommo
Si l'heure ou le statut d'une visite change dans Kommo, l'écart est détecté (réconciliation / webhook), **rapproché du calendrier** et soumis à validation si le nouveau créneau enfreint une règle ; jamais d'écrasement silencieux.

### 8.7 Fuseau horaire
Tout est stocké en instant universel et calculé en `Africa/Casablanca`. Les conversions décisives (validation du délai de 12 h, jour d'une visite, plafond quotidien) sont faites **dans la base** (données de fuseau à jour de Supabase), pas dans le code de l'application, pour que les changements d'heure du Ramadan soient corrects ; l'affichage utilise `Intl`.

## 9. Closing, Closed Won, Closed Lost

- **Closing** : le closer (responsable Kommo) voit le dossier de l'application ; le SDR d'origine est conservé ; la visite est associée.
  Qui déplace le lead vers Closing après confirmation de la visite ? **Proposition [D8]** : une automatisation Kommo (PS-09 / PS-10) déclenchée par *Appointment Status = Confirmé*, car Kommo reste responsable des tâches et du pipeline ; l'application ne déplace pas d'étape (option activable plus tard).
- **Closed Won** → l'application vérifie : statut de contrat *Signé*, mandat disponible, date de signature, SDR et closer renseignés, validation du logement confirmée. Sinon : **aucun onboarding**, alerte administrateur, régularisation possible.
  Si tout est en règle (une seule fois, par garde d'unicité) : propriétaire créé ou associé → logement créé (statut `onboarding`, jamais « actif ») → mandat copié dans `documents` (type `contrat_gestion`, stockage privé) → onboarding existant (8 étapes) → affectation à l'**Onboarding Manager** (règle à définir, Q3) → notification → opportunité mise à jour → liens Kommo conservés. `demarrerOnboarding` (action manuelle existante) et ce déclenchement automatique partagent la même garde.
- **Closed Lost** : motif obligatoire relu dans Kommo, historique et estimations conservés, visites futures annulées, rappels clôturés **dans l'application** (les tâches Kommo restent gérées par Kommo). **Réactivation** : l'opportunité existante est rouverte (même clé), jamais dupliquée ; un logement précédemment refusé exige une nouvelle validation humaine.

## 10. Droits

### 10.1 Profils
Profils types dans les paramètres (modèles de droits, comme aujourd'hui) : **CEO / administrateur**, **SDR**, **Closer**, **Opérations**. Un SDR n'a **aucun** droit sur la comptabilité, les paramètres, les données financières internes, ni sur l'export.

### 10.2 Portée « dossiers attribués » [D3]
Ajout d'une **portée** au droit d'un utilisateur (colonne sur `permissions`) : `tous` (valeur par défaut : **aucun utilisateur existant ne change**) ou `attribues`. Une portée `attribues` limite l'accès aux opportunités dont l'utilisateur est le SDR ou le closer. Appliquée **dans la base** (fonctions de droit + règles RLS) sur `crm_leads`, `crm_biens`, `crm_appels`, `estimations`, `visites` et pièces liées, puis revérifiée dans chaque action serveur, chaque recherche, chaque téléchargement. Pas d'endpoint d'export de masse pour ces profils.
L'utilisateur désactivé perd l'accès immédiatement (déjà géré par `actif`). Le SDR ne peut pas modifier *Property Approval*, la date de validation ni les observations du CEO (colonnes protégées par la base et par l'action serveur).

### 10.3 Confidentialité financière
Les écrans et données internes (paramètres financiers, suivi des conversions, marges, chiffre d'affaires interne, rentabilité) restent réservés à la portée « tous » / administrateur. **Audit écran par écran de l'Estimateur en Phase 3** (la page Suivi, les paramètres) avant d'y donner accès à un SDR.

## 11. Référentiel « Property Standards » et reporting

- Aucun référentiel de qualification n'existe : création d'un référentiel **configurable par le CEO** (quartiers prioritaires / à valider / exclus, typologies acceptées, équipements et photos obligatoires, critères complémentaires), initialisé avec vos listes. Les quartiers réutilisent le référentiel existant (`marche_quartiers` et alias) pour éviter une seconde liste. Un quartier inconnu = validation humaine. Ces critères produisent des **alertes et recommandations seulement** ; la décision reste humaine (aucune validation automatique, aucune IA). « Étage élevé » n'est pas défini tant que vous ne l'avez pas fixé.
- **Reporting commercial** : l'application ne reçoit que les leads validés. Pour des taux de conversion corrects depuis les leads Meta, un **stockage analytique minimal** est tenu pour **tous** les leads du pipeline (identifiant, dates, statuts et passages d'étape, SDR, source, résultat du premier contact, motif de perte ; **ni nom ni téléphone**). Les indicateurs distinguent les **événements d'une période** et les **cohortes de leads acquis** pendant la période, avec un dénominateur défini pour chaque taux (spécifié en Phase 6). Les coûts publicitaires proviennent du Marketing (Meta Ads, PR #28) ; jamais inventés. Les indicateurs financiers sont réservés au CEO.
- Le CPL et l'alerte « écart avec le CRM » du Marketing seront **repointés** sur ce stockage analytique.

## 12. Supervision (CEO)

Page unique `Paramètres > Intégrations > Kommo` : état de la connexion et de l'authentification (échéance du jeton), compte et pipeline, webhooks (réception, état de l'abonnement), compteurs de synchronisations réussies / échouées, événements en attente, opportunités désynchronisées, erreurs de mapping / fichiers / calendrier. Actions : tester la connexion, synchroniser une opportunité, relancer un événement, actualiser les mappings, réconcilier un dossier, consulter une erreur, **suspendre l'intégration**, lancer un import historique **en simulation puis réel**. Les journaux ne montrent jamais de jeton.

## 13. Migrations prévues (additives, relançables, avec retour arrière)

| N° (indicatif) | Contenu |
|---|---|
| 0021 | Fondation : connexion Kommo (chiffrée), mappings (champs, statuts, utilisateurs, motifs de perte), liens externes, **boîte d'événements**, journal de synchronisation, conflits, audit |
| 0022 | Opportunités : colonnes de liaison et de validation sur `crm_leads` / `crm_biens`, `proprietaires`, portée des droits + fonctions et règles RLS, tests de non-régression |
| 0023 | Stockage analytique minimal (leads, passages d'étape) |
| 0024 | Visites : paramètres, disponibilités, réservations (contrainte d'exclusion), historique, fonction de réservation |
| 0025 | Estimations : fichier PDF et version de fichier ; onboarding automatique (garde d'unicité) |
| 0026 | Référentiel Property Standards |

## 14. Organisation du code

`src/lib/kommo/` (client API, authentification, mapping, normalisation des numéros E.164, lecture des webhooks, règles d'éligibilité et de synchronisation, réconciliation : une grande partie en fonctions pures testées), `src/app/api/kommo/webhook/[jeton]/route.ts`, `src/app/api/cron/kommo-*`, `src/app/(app)/parametres/integrations/`, `src/lib/visites/`, `src/app/(app)/visites/`. Conventions du projet respectées (français, composants existants, tests `node --test` + test SQL).

## 15. Automatisations Kommo PS-01 à PS-13

Elles restent **dans Kommo**. L'application les respecte et ne les remplace pas : **PS-01** Round Robin (étape « Round Robin » des Salesbots), **PS-02/03/04/05/06/07** tâches, alertes et relances, **PS-08** génération et envoi (l'application génère ; l'envoi est manuel), **PS-09/10** rappels et transfert au closer, **PS-11/13** suivi et réactivation, **PS-12** transmission aux opérations (l'application s'en charge à « Closed Won »). SLA : Kommo propose une pause « sauf heures de service » et des heures actives pour les déclencheurs ; le comportement exact du Round Robin hors horaires n'est pas confirmé. Aucun moteur SLA n'est construit dans l'application ; un guide de configuration Kommo sera fourni en Phase 1.
