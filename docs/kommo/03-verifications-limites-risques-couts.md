# Intégration Kommo × Perfect Stay — 03 · Vérifications, limites de Kommo, risques, coûts

Date : 13/12/2026 · Phase 0.

**Méthode et fiabilité.** Les sites de documentation de Kommo et de Google ne sont pas accessibles directement depuis l'environnement de développement (réseau restreint). Chaque point ci-dessous a été vérifié par des **recherches ciblées sur les domaines officiels** (`developers.kommo.com`, `support.kommo.com`, `kommo.com`, `developers.google.com`), dont les extraits datent parfois de plusieurs mois.
✅ confirmé par la documentation officielle · ⚠️ confirmé en partie ou à tester en conditions réelles · ❓ non trouvé.
**Rien n'est supposé** : tout point ⚠️ ou ❓ est un test de la Phase 1, sur un compte ou un pipeline de test, avant d'écrire du code qui en dépend.

## 1. Capacités de l'API Kommo vérifiées

| Sujet | Constat | Statut | Source |
|---|---|---|---|
| Jeton longue durée | Intégration **privée** : jeton de 1 jour à 5 ans, créé par un administrateur, sans jeton de rafraîchissement, affiché une seule fois, révocable | ✅ | [Long-lived token](https://developers.kommo.com/docs/long-lived-token) · [Intégration privée](https://developers.kommo.com/docs/private-integration) |
| OAuth 2.0 | Code valable 20 min ; jeton d'accès 24 h ; jeton de rafraîchissement 3 mois, remplacé à chaque usage ; révoqué si inutilisé 3 mois. La doc est ambiguë sur l'usage de l'ancien jeton de rafraîchissement | ✅ / ⚠️ | [OAuth 2.0](https://developers.kommo.com/docs/oauth-20) |
| Abonnement aux webhooks par l'API | `POST /api/v4/webhooks`, lecture `GET` ; administrateur uniquement ; **plans Advanced, Pro, Enterprise** ; 100 webhooks au maximum | ✅ | [Add webhook](https://developers.kommo.com/reference/add-webhooks) · [Webhooks](https://developers.kommo.com/docs/webhooks-general) |
| Événements de lead | `add_lead`, `update_lead`, `delete_lead`, `status_lead`, `responsible_lead`, `restore_lead`, `note_lead` ; contacts : `add_contact`, `update_contact` ; tâches : ajout, modification, suppression (nom exact de la modification à confirmer) | ✅ / ⚠️ | [Webhook events](https://developers.kommo.com/reference/webhook-events) |
| Contenu d'un webhook | Données regroupées par entité (tableaux ajout / modification / suppression) ; la suppression ne porte que les identifiants ; contient l'identifiant et le sous-domaine du compte | ✅ | [Webhooks](https://developers.kommo.com/docs/webhooks-general) |
| Signature des webhooks généraux | **Aucune signature documentée** (la signature HMAC-SHA1 `X-Signature` existe seulement pour les webhooks de messagerie) | ⚠️ à confirmer | [Chats webhooks](https://developers.kommo.com/reference/receiving-chat-webhooks) |
| Rejeu | Réponse 2xx attendue ; **les webhooks de messagerie ne sont pas renvoyés** en cas d'échec ; comportement des webhooks généraux non précisé : on le considère comme **non rejoué** | ⚠️ | idem |
| Leads | Liste (250 par page, paramètre `with`), lecture, mise à jour (`PATCH`), `loss_reason_id`, `closed_at`, `custom_fields_values` ; **filtre d'une seule étape d'un seul pipeline** | ✅ | [Leads list](https://developers.kommo.com/reference/leads-list) · [Updating leads](https://developers.kommo.com/reference/updating-leads) |
| Pipelines et étapes | Lecture ; étapes système *Closed – Won* (**142**) et *Closed – Lost* (**143**) | ✅ | [Pipelines](https://developers.kommo.com/reference/leads-pipelines-and-stages) |
| Motifs de perte | `GET /api/v4/leads/loss_reasons` | ✅ | [Loss reasons](https://developers.kommo.com/reference/loss-reasons) |
| Champs personnalisés | Types texte, nombre, case, liste, liste multiple, date, URL, texte long, adresse, prix, **fichier**, suivi, entité liée… ; **création par l'API, administrateur uniquement** ; valeurs de liste par `enum_id` ou `enum_code` ; code symbolique | ✅ | [Custom fields](https://developers.kommo.com/reference/custom-fields) · [Add](https://developers.kommo.com/reference/add-custom-fields) |
| Utilisateurs | `GET /api/v4/users` (administrateur) avec droits `is_admin`, `is_active`, groupe, rôle ; rôles `GET /api/v4/roles` ; groupes via le compte | ✅ | [Users](https://developers.kommo.com/reference/users-list) · [Roles](https://developers.kommo.com/reference/user-roles-list) |
| Tâches | Création `POST /api/v4/tasks` ; clôture avec `id`, `result`, `is_completed` | ✅ | [Add tasks](https://developers.kommo.com/reference/add-tasks) · [Edit tasks](https://developers.kommo.com/reference/edit-tasks) |
| Notes | `/api/v4/{entité}/notes` ; types texte, message de service, **pièce jointe** (`file_uuid`)… | ✅ | [Notes types](https://developers.kommo.com/reference/notes-types) |
| Fichiers | API Files : session d'envoi, envoi par parties, version de fichier, rattachement à un lead (onglet Média), note « pièce jointe », champ « fichier ». Portée « accès aux fichiers » requise. Flux de bout en bout et limites de taille **non vérifiés** | ✅ / ⚠️ | [Files API](https://developers.kommo.com/reference/files-api-key-features) · [Attacher](https://developers.kommo.com/reference/attached-to-entity) |
| Limites | **7 requêtes par seconde (par adresse IP)** ; 429 puis, en cas d'abus, **blocage de l'IP (403)** ; 250 éléments par page (422 au-delà) | ✅ | [Limitations](https://developers.kommo.com/docs/limitations) |
| Journal d'événements | `GET /api/v4/events` avec filtres par type (changement d'étape, de responsable, de valeur de champ) et par date ; 250 par page. L'**auteur** d'un changement de champ est à vérifier | ✅ / ⚠️ | [Events](https://developers.kommo.com/reference/events-types) · [Filtres](https://developers.kommo.com/reference/events-filtration) |
| Lire une conversation WhatsApp | Conversations et messages lisibles par l'API (messages avec lien de pièce jointe) ; **accès aux médias WhatsApp natifs avec notre jeton, droits et durée de vie des liens : non confirmés** | ⚠️ | [Conversations](https://developers.kommo.com/reference/get-talks) · [Messages](https://developers.kommo.com/reference/get-conversation-messages) |

## 2. Limites de Kommo qui influencent la conception

1. **Webhooks non signés** : sécurité par adresse secrète + relecture API (§4.3 de l'architecture).
2. **Pas de rejeu garanti** : boîte d'événements persistante, reprise planifiée, **réconciliation** quotidienne.
3. **Plan minimum Advanced** pour les webhooks par l'API ; les Salesbots (Round Robin, relances PS-xx) ne peuvent pas être **lancés** sur le plan Base. Les leads par siège sont limités selon le plan.
4. **7 requêtes par seconde par IP** : l'application tourne sur Vercel (adresses variables) : file et lots, nouvel essai sur 429, jamais de boucle de lecture sans limite.
5. **Pas de verrouillage documenté d'un champ pour un utilisateur donné** : la validation du logement est protégée par le **contrôle de l'auteur** (architecture §4.4) et, en repli, par une confirmation du CEO dans l'application.
6. **Attribution publicitaire** : il n'est **pas documenté** que l'intégration Facebook Lead Ads de Kommo enregistre les identifiants de campagne, d'ensemble ou de publicité ; l'attribution passe par les **UTM et les étiquettes**. Les champs « Meta Campaign / Ad Set / Ad / Form ID » ne sont donc renseignés que s'ils existent réellement ; sinon ils restent vides (jamais inventés). Test sur un lead réel en Phase 1.
7. **Round Robin** : c'est une étape de Salesbot (2 à 100 options) ; il redémarre si le robot est modifié ou inutilisé 30 jours ; **le comportement hors horaires n'est pas confirmé** (la pause « sauf heures de service » et les heures actives des déclencheurs existent). Le SLA « minutes ouvrées » se configure donc dans Kommo ; correctif proposé : ne pas construire de moteur SLA dans l'application.
8. **Détection des appels WhatsApp** : aucune API documentée trouvée : « premier contact » et « résultat » restent **déclaratifs** (comme prévu), jamais présentés comme preuve.
9. **Doc incohérente par endroits** (comportement de l'ancien jeton de rafraîchissement ; nombre de pipelines) : confirmé par test, pas par supposition.

## 3. Google Calendar

| Sujet | Constat | Statut |
|---|---|---|
| Disponibilités sans voir le contenu | `freeBusy.query` renvoie uniquement les périodes occupées, sur la plage et dans le fuseau demandés ; portées `calendar.freebusy` / `calendar.events.freebusy` | ✅ [source](https://developers.google.com/workspace/calendar/api/v3/reference/freebusy/query) |
| Compte de service | Google recommande, pour agir « pour le compte d'un utilisateur », la **délégation de domaine** (Google Workspace) ; avec un compte de service seul, celui-ci est propriétaire des données créées. L'invitation d'invités par un compte de service sans délégation est **à vérifier** | ⚠️ |
| Alternative | Consentement OAuth du closer (jeton à renouveler, écran de consentement à configurer) | ⚠️ |
Décision attendue en Phase 4 (question Q5) : compte de service + calendrier dédié partagé (recommandé), ou OAuth du closer.

## 4. Risques de sécurité et mesures

| # | Risque | Mesure |
|---|---|---|
| S1 | Jeton Kommo volé ou divulgué (droits administrateur) | Chiffré en base, jamais côté navigateur ni dans les journaux, durée 1 an avec alerte, rotation et révocation, portées minimales, audit |
| S2 | Webhook falsifié (pas de signature) | Adresse secrète, vérification du compte, **aucune action sur la foi du contenu** : relecture API authentifiée, limitation de débit |
| S3 | **SDR qui se valide lui-même un logement** dans Kommo | Contrôle de l'auteur du changement, repli par confirmation CEO, champ protégé côté application |
| S4 | SDR qui lit les dossiers des autres (URL modifiée, recherche, export, API directe) | Portée « dossiers attribués » appliquée **dans la base** + actions serveur + téléchargements ; pas d'export de masse ; tests dédiés |
| S5 | « Confused deputy » : l'intégration (droits administrateur) exécute une action pour un SDR | Les actions déclenchées par un utilisateur sont **autorisées avec ses droits** avant d'utiliser le jeton de l'intégration |
| S6 | Régression de droits sur les tables existantes | Valeur par défaut « tous » pour les utilisateurs existants ; test SQL étendu avant/après |
| S7 | Fuite via les journaux (téléphones, jetons) | Journaux sans secret, charges utiles réduites aux identifiants, durée de conservation |
| S8 | Document d'estimation exposé | Stockage privé, accès authentifié ou lien temporaire signé, jamais public |
| S9 | Boucles ou doublons de synchronisation | Unicité en base, identifiants d'opération, comparaison de valeurs, état le plus récent seulement |
| S10 | Réservation en double ou contournée | Fonction transactionnelle + contrainte d'exclusion en base ; vérifications serveur |
| S11 | Données personnelles hors du Maroc | Voir §5 |
| S12 | Panne de Kommo ou jeton expiré | Suspension propre, alerte, file reprise, aucune perte (réconciliation) |

## 5. Protection des données (à faire valider juridiquement)

- Les propriétaires et leurs logements sont des **données personnelles** (loi marocaine 09-08 ; RGPD si applicable). Kommo se présente comme **sous-traitant** et indique pouvoir traiter et transférer des données **hors du pays du client (dont les États-Unis)** ; pas de localisation précise ni de contrat de sous-traitance trouvés. Points à faire valider : déclaration / autorisation CNDP du traitement, **transferts internationaux** (Kommo, Google), durée de conservation, droit d'accès et d'opposition.
- L'application n'enregistre que le strict nécessaire : stockage analytique **sans nom ni téléphone**, pas de recopie des conversations, pas de stockage de photos par défaut.

## 6. Coûts supplémentaires

| Poste | Estimation | Remarque |
|---|---|---|
| Kommo | **Plan Advanced au minimum** pour les webhooks par l'API et le lancement des Salesbots ; ~35 $ par utilisateur et par mois annoncés à partir du 01/09/2026 (⚠️ à confirmer, ancien tarif possible) ; 3 à 4 sièges (CEO, 2 SDR, closer futur) | Supplément **seulement si le plan actuel est inférieur** (question Q1) |
| Google Calendar / Google Cloud | 0 | API gratuite ; compte de service sans coût |
| Génération du PDF (option A) | 0 | Peut nécessiter une fonction plus lourde sur Vercel (plan à confirmer) |
| Supabase / Vercel | 0 à une montée de plan | Sauvegardes, durée de fonction, fréquence des tâches (déjà couvertes par `pg_cron`) |
| n8n / Make / autre intermédiaire | **0 (aucun)** | Conforme à la mission |
| Revue juridique | ponctuelle | Voir §5 |
| Développement | voir `04-plan.md` | Hors abonnements |

## 7. Ce qui reste à vérifier (tests de la Phase 1, sur un compte ou un pipeline de test)

Format et abonnement exacts des webhooks (corps, encodage, événements de tâches) · signature éventuelle · reprise en cas d'échec · auteur des changements de champ dans le journal d'événements · API Files de bout en bout (taille maximale, rattachement, lecture d'un fichier téléversé par un utilisateur) · accès aux photos WhatsApp via l'API · présence des données d'attribution Meta dans un lead réel · comportement du Round Robin hors horaires · création de champs par l'API avec codes symboliques · droits du jeton longue durée.
