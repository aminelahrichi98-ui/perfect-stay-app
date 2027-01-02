# Intégration Kommo × Perfect Stay — 01 · Audit de l'existant

Date : 13/12/2026 · Phase 0 · Statut : constat. **Aucun fichier de l'application n'a été modifié, aucune action externe n'a été faite.**

Méthode : lecture du code (`src/`, 20 migrations SQL, tests, docs, `vercel.json`, `.env.example`) et du schéma tel que décrit par les migrations. Ce qui ne se lit pas dans le code
(plans Vercel / Supabase / Kommo, configuration réelle du compte Kommo, contenu des tables en production) est marqué **à confirmer**.

## 1. Technique en place (résumé)

| Sujet | Constat |
|---|---|
| Application | Next.js 16.3.8 (App Router), React 19, TypeScript, Tailwind v4, zod 4. Installable sur téléphone (PWA). |
| Base de données | Supabase (Postgres) : authentification, stockage privé, **Row Level Security**. Migrations SQL numérotées (0001 à 0020), relançables, appliquées à la main dans le SQL Editor. |
| Hébergement | Vercel. Tâches planifiées : `vercel.json` (quotidiennes) et Supabase `pg_cron` + `pg_net` (déjà utilisés pour la synchronisation iCal : fréquence libre). Plan Vercel / Supabase : **à confirmer**. |
| Services externes déjà branchés | Anthropic (lecture des rapports PriceLabs, commentaire du Marketing), Meta (webhook de leads signé ; lecture Meta Ads si la PR #28 est fusionnée), site vitrine (webhook de « Revenue Audit »). Aucun n8n, Make, Zapier. |
| Tests | 33+ fichiers de tests unitaires (231 tests ; 3 échecs connus dus au fuseau horaire de l'environnement de test) et un test SQL des droits sur une vraie base Postgres en mémoire (`npm run test:sql`). |
| Fuseau horaire | `Africa/Casablanca` partout (calculs de jours en UTC + `Intl`). **Attention** : l'environnement de test actuel a des données de fuseau obsolètes pour le Maroc (3 tests d'heure échouent) : les tests du module de visites devront être fiables malgré cela (voir `02`, §8.7). |

## 2. Droits et rôles (point central de la mission)

- **Modèle actuel** : un profil (`profiles` : type équipe / propriétaire / prestataire, pôles, administrateur) et des droits **par module** « Voir » et « Modifier » (`permissions`), appliqués par la base (`a_droit(module, niveau)`, `est_admin()`).
  Règle déjà en place : on ne peut pas donner un droit qu'on n'a pas.
- **Il n'existe pas** de rôles « SDR », « Closer » ni de notion de **dossier attribué** pour les droits : un utilisateur qui a « CRM – voir » voit **tous** les prospects. Le filtre « moi » de la liste CRM est un confort d'affichage, pas une restriction.
  Idem pour l'Estimateur : la recherche de prospect (`rechercherLeads`) lit tout ce que le droit « CRM – voir » permet.
- **Conséquence** : la règle « un SDR ne voit que ses opportunités » (§17) demande une **nouvelle règle de sécurité par dossier**, appliquée dans la base et dans chaque action serveur. C'est le chantier de sécurité le plus sensible de la mission : il touche des tables existantes (`crm_leads`, `crm_biens`, `crm_appels`, `estimations`…).
- Le principe « les restrictions d'interface seules sont insuffisantes » est déjà respecté par l'application (RLS partout, actions serveur qui revérifient les droits).

## 3. CRM existant

- `crm_leads` (nom, téléphone, e-mail, ville, type de bien, source, campagne, **7 étapes** `nouveau, appele, rdv, estimation, proposition, signe, perdu`, motif de perte, `responsable_id`, `meta_lead_id` unique, `logement_id`), `crm_appels`, `crm_etapes` (journal de chaque étape), `crm_webhook_journal`.
- `crm_biens` : **plusieurs logements par prospect** (quartier, adresse, résidence, type, chambres, surface, équipements, ameublement, exploitation actuelle, loyer, revenus, photos, attentes…). C'est déjà le bon support pour « un propriétaire, plusieurs logements ».
- Lecture des leads Meta : webhook signé `/api/meta/leads` qui **crée des leads dans `crm_leads`**. Une fois Kommo la source des leads, c'est un **second moteur de réception** : il faudra l'éteindre au basculement (décision D7).
- Le passage « signé → démarrer l'onboarding » existe (`demarrerOnboarding`) : il crée un logement en statut `onboarding` à partir du lead, de façon idempotente (`crm_leads.logement_id`).
- **Aucune entité « propriétaire »** : le propriétaire est un prospect, puis du texte (`logements.proprietaire_nom`, adresse, ICE) et, éventuellement, un compte de type « propriétaire » relié au logement (`logement_proprietaires`).

## 4. Estimateur et PDF

- Estimateur v2 complet (base de marché PriceLabs par quartier / typologie, versions figées, 3 scénarios, calcul déterministe, comparaison longue durée, historique, suivi) : **à réutiliser sans toucher aux formules**.
- Une estimation est déjà liée à un prospect et à un logement (`lead_id`, `bien_id`), versionnée (`numero_version`, `racine_id`), avec un instantané figé des chiffres et un journal d'événements (`estimation_evenements`).
- Statuts : `brouillon → à valider → validée → envoyée → archivée`. « Envoyée » est une action explicite (`marquerEnvoyee`), conforme à la règle « générer ≠ envoyer » de la mission.
  Correspondance proposée avec Kommo : *Générée* = `validée`, *Envoyée* = `envoyée`.
- **Point important : le « PDF » est aujourd'hui une page HTML mise en page en A4 que l'utilisateur imprime (`window.print()`)**. Il n'existe **aucun fichier PDF** généré côté serveur ni stocké pour les estimations (la bibliothèque `pdf-lib` ne sert qu'aux factures et rapports mensuels).
  La mission exige un PDF **conservé, versionné et synchronisé vers Kommo** : c'est donc un développement nouveau (voir `02` §7.3, décision D4).
- Recherche de données de marché : correspondance stricte quartier / typologie / chambres, alertes et confirmation explicite en cas d'approximation, source et date conservées : conforme à la mission (§11.3).

## 5. Logements, propriétaires, contrats, onboarding

- `logements` : `type` limité à `appartement, villa, riad, studio, autre`, `statut` `onboarding | actif | en_pause`, adresse, tarifs, accès. Pas de lien vers un propriétaire structuré ni vers un prospect (le lien est porté par `crm_leads.logement_id`).
- `documents` : types `contrat_gestion, fiche_police, contrat_location, etat_des_lieux, autre` dans un stockage privé, horodatés par la base : **le mandat signé peut y être rangé** (`contrat_gestion`). Il n'y a pas de module « contrats » à proprement parler.
- Onboarding : 8 étapes par logement (`onboarding_etapes`) et tâches. **Aucune règle d'attribution à un « Onboarding Manager »** n'existe (la mission suppose « les règles existantes » : elles sont à définir, question Q3).
- Calendrier : le module « Calendrier » ne gère que les **réservations Airbnb par iCal**. **Aucune réservation de visite, aucun Google Calendar.**

## 6. Tableau de bord, Marketing, paramètres

- Dashboard : cartes CRM (leads appelés de la semaine, biens signés du mois) calculées depuis `crm_leads` / `crm_etapes`. Elles ne verront plus que les leads validés une fois Kommo source des leads : **à repointer**.
- Marketing : le coût par lead divise les dépenses par le nombre de leads de `crm_leads`. **Régression à anticiper** : une fois les leads non validés restés dans Kommo, ce CPL serait faux. La PR #28 (rapport du matin Meta) compare aussi les leads de Meta au CRM (alerte « écart avec le CRM ») : cette alerte donnerait de fausses alertes.
- Paramètres : onglets existants (utilisateurs, entreprise, import) : un onglet « Intégrations » s'y ajoute naturellement, réservé aux administrateurs.
- Réception des webhooks : `src/lib/supabase/proxy.ts` ne laisse passer sans connexion que `/api/meta`, `/api/site`, `/api/creative`, `/api/cron` : **`/api/kommo` devra y être ajouté**.

## 7. Ce qui peut être réutilisé / modifié / créé

| Besoin de la mission | Verdict | Détail |
|---|---|---|
| CRM interne des opportunités qualifiées | **Réutiliser + enrichir** | `crm_leads` + `crm_biens` : colonnes de liaison Kommo, validation, SDR / closer. Pas de second CRM. |
| Estimateur, base PriceLabs, calcul, versions | **Réutiliser tel quel** | Ajouter seulement la sélection d'un prospect Kommo (déjà le parcours) et le préremplissage depuis `crm_biens`. |
| PDF d'estimation | **Créer** | Génération serveur d'un vrai fichier + stockage + version. |
| Droits par module | **Réutiliser** | Ajouter une **portée** « dossiers attribués » aux droits (rétro-compatible) et des profils types SDR / Closer. |
| Règles de sécurité par dossier | **Créer / modifier** | Sur `crm_leads`, `crm_biens`, `crm_appels`, `estimations` et liés. Tests de non-régression obligatoires. |
| Propriétaire (fiche) | **Créer (minimal)** | Table `proprietaires` pour dédoublonner un propriétaire à plusieurs logements. |
| Onboarding automatique | **Réutiliser + enrichir** | `demarrerOnboarding` devient une fonction partagée (manuelle ou automatique), toujours idempotente. |
| Documents (mandat signé) | **Réutiliser** | Type `contrat_gestion`. |
| Réservation des visites, disponibilités closer, Google Calendar | **Créer** | Nouveau module ; le « Calendrier » existant (Airbnb) n'est pas touché. |
| Dashboard CEO « Sales Performance » | **Créer** (dans le dashboard) | + stockage analytique minimal des leads Kommo. |
| Réception Meta existante | **Modifier** | Interrupteur pour l'éteindre au basculement. |
| CPL du Marketing / alerte CRM de la PR #28 | **Modifier** | Lire les leads dans Kommo (stockage analytique) au lieu de `crm_leads`. |
| Intégration Kommo (client, webhooks, mappings, file d'événements, journaux, supervision) | **Créer** | Isolée dans `src/lib/kommo/` et `src/app/(app)/parametres/integrations/`. |

## 8. Risques de régression (à protéger par des tests)

1. **Droits** : toute modification de règle de sécurité sur `crm_leads`, `crm_biens`, `estimations`, `documents` peut retirer ou donner des accès par erreur. Les utilisateurs existants gardent la portée « tous » ; le test SQL des droits est étendu.
2. **Indicateurs** : dashboard, Marketing, Estimateur > Suivi lisent les étapes CRM actuelles. La correspondance des étapes Kommo → étapes CRM doit conserver le sens de chaque indicateur.
3. **Double réception des leads Meta** (application + Kommo) tant que l'interrupteur n'est pas basculé.
4. **Onboarding en double** : manuel (`demarrerOnboarding`) et automatique doivent partager la même garde d'idempotence.
5. **Webhooks** : la route doit être publique (sans connexion) tout en étant protégée autrement.
6. **Tests de fuseau** : l'environnement de développement a un fuseau « Maroc » obsolète : les tests de visites ne doivent pas en dépendre.
