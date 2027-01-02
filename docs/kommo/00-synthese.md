# Intégration Kommo × Perfect Stay — Phase 0 : synthèse, décisions et questions

Date : 13/12/2026.
**Statut : proposition à valider. Aucun fichier de l'application n'a été modifié, aucune migration n'a été appliquée, aucune connexion à Kommo n'a été faite.** Les sites de documentation de Kommo et de Google ne sont pas accessibles directement depuis l'environnement de développement : les capacités de l'API ont été vérifiées par recherches ciblées sur leurs domaines officiels et chaque point est marqué ✅ / ⚠️ / ❓ dans `03` ; tout ce qui n'est pas ✅ sera testé en Phase 1 sur un compte de test **avant** d'écrire du code qui en dépend.

| Fichier | Contenu |
|---|---|
| `00-synthese.md` | Ce fichier : les 13 points demandés, décisions, questions |
| `01-audit.md` | Audit de l'existant, réutilisable / à modifier / à créer, risques de régression |
| `02-architecture.md` | Architecture cible, flux, source de vérité, sécurité, estimateur, visites, closing, droits, migrations |
| `03-verifications-limites-risques-couts.md` | Capacités de Kommo vérifiées (avec sources), limites, risques de sécurité, protection des données, coûts |
| `04-plan.md` | Plan par phases, tests, portes de validation |

## Les 13 points demandés

**1. Audit technique.** Next.js 16 / Supabase / Vercel ; droits par module appliqués par la base ; CRM, Estimateur v2 et base PriceLabs matures et testés ; 20 migrations relançables ; aucun n8n ni intermédiaire. Détails : `01`.

**2. Ce qui existe déjà.** CRM avec **plusieurs logements par prospect** ; Estimateur (versions figées, statuts brouillon → validée → envoyée, « envoyée » = action explicite) ; stockage privé ; onboarding en 8 étapes et action « signé → démarrer l'onboarding » idempotente ; type de document `contrat_gestion` ; tâches planifiées par Supabase (`pg_cron`) ; réception de leads Meta signée.

**3. Ce qui peut être réutilisé.** Tout le CRM (on **enrichit** `crm_leads` et `crm_biens` : pas de second CRM), l'Estimateur sans toucher aux formules, les droits par module, le stockage privé, `documents`, l'onboarding, le mécanisme de tâches planifiées, les composants d'interface.

**4. Ce qui doit être modifié.** Les règles de sécurité de `crm_leads`, `crm_biens`, `crm_appels`, `estimations` (accès par dossier attribué) ; la réception Meta existante (à éteindre au basculement) ; le CPL du Marketing et l'alerte « écart avec le CRM » de la PR #28 ; les cartes CRM du dashboard ; `proxy.ts` (route publique des webhooks).

**5. Ce qui doit être créé.** Le module d'intégration (`src/lib/kommo/`) et son écran `Paramètres > Intégrations > Kommo` ; une **boîte d'événements** persistante ; les tables de correspondance (champs, statuts, utilisateurs) ; la fiche `proprietaires` ; la **génération d'un vrai PDF serveur** (aujourd'hui le « PDF » est une page que l'on imprime) ; le module de **réservation des visites** avec Google Calendar ; le référentiel Property Standards ; le stockage analytique minimal pour le reporting ; la supervision CEO.

**6. Architecture cible.** Kommo = vérité commerciale ; Perfect Stay = vérité de l'estimation, des visites, de l'onboarding. Un webhook ne fait que **déclencher** : l'application relit toujours le lead dans l'API Kommo authentifiée avant d'agir. Intégration directe API + webhooks, jeton longue durée chiffré, aucun intermédiaire. Détails : `02`.

**7. Flux de données.** Webhook → vérification → boîte d'événements → réponse immédiate → relecture API → règles d'éligibilité → création / mise à jour idempotente → journal ; reprise et réconciliation périodiques ; écritures vers Kommo limitées aux champs de l'application (estimation, visite). Un lead n'entre dans l'application que s'il est **à l'étape Estimation & Appointment, avec Property Approval = Validé décidé par un valideur autorisé**. Schémas : `02` §2, §6.

**8. Migrations.** Six migrations additives (0021 à 0026) : fondation de l'intégration, opportunités + propriétaires + portée des droits, stockage analytique, visites, PDF d'estimation et onboarding automatique, référentiel de qualification. Rien de destructif. Détail : `02` §13.

**9. Limites de Kommo.** Webhooks généraux **sans signature documentée** et sans rejeu garanti ; webhooks par l'API réservés au plan **Advanced** et au-dessus (les Salesbots ne se lancent pas en plan Base) ; **7 requêtes par seconde et par IP** ; aucun verrouillage de champ par utilisateur documenté ; attribution Meta (campagne, ensemble, publicité, formulaire) **non documentée** pour les formulaires Meta (UTM et étiquettes) ; lecture des photos WhatsApp via l'API à confirmer ; Round Robin dans les Salesbots, comportement hors horaires non confirmé ; appels WhatsApp non détectables (données déclaratives). Détail : `03` §2.

**10. Risques de sécurité.** Principal : **un SDR qui se valide lui-même un logement dans Kommo** (contrôle de l'auteur du changement, repli par confirmation du CEO) ; webhook falsifié ; fuite du jeton (droits administrateur) ; confusion des droits entre l'intégration et l'utilisateur ; **régression de droits** sur les tables existantes ; transfert de données hors du Maroc. Mesures : `03` §4–§5.

**11. Coûts supplémentaires.** Kommo : **plan Advanced au minimum** (~35 $ par utilisateur et par mois annoncés, à confirmer) — supplément seulement si votre plan est inférieur ; Google Calendar : 0 ; PDF : 0 (peut demander une fonction Vercel plus lourde) ; n8n / Make : aucun ; revue juridique ponctuelle. Détail : `03` §6.

**12. Plan d'implémentation.** 7 phases, une demande de fusion par phase, livraison désactivée par défaut, 55 à 85 jours de développement au total (indicatif). Détail : `04`.

**13. Questions réellement bloquantes** : voir ci-dessous (6 questions).

## Écarts entre la mission et l'existant (à connaître avant de valider)

1. **Pas de rôles SDR / Closer ni de droits « par dossier »** : aujourd'hui, « CRM – voir » donne accès à **tous** les prospects. Les restreindre aux dossiers attribués est le chantier de sécurité le plus sensible ; je propose une **portée** ajoutée aux droits, avec « tous » par défaut pour ne **rien changer** aux utilisateurs actuels.
2. **Le « PDF » d'estimation est une page imprimée**, pas un fichier : la synchronisation vers Kommo demande de créer un vrai PDF serveur.
3. **Le CRM actuel reçoit déjà les leads Meta** : une fois Kommo la source, c'est un second moteur à éteindre ; les chiffres du Marketing (CPL, rapport du matin) et du dashboard qui s'appuient sur `crm_leads` devront lire Kommo.
4. **« Onboarding Manager selon les règles existantes »** : aucune règle d'attribution n'existe dans l'application.
5. **« Estimation envoyée »** : l'envoi se fait dans WhatsApp (Kommo) ; l'application ne peut pas le détecter. L'automatisation PS-08 est décrite « génération et envoi » : je suis le §11.6 (**envoi manuel**, statut déclaratif).
6. **Le SLA en minutes ouvrées** et le Round Robin restent dans Kommo ; aucun second moteur dans l'application.

## Décisions à valider (ma recommandation en premier)

| # | Décision | Recommandation |
|---|---|---|
| **D1** | Authentification Kommo | **Jeton longue durée** d'intégration privée (1 an, alerte à 30 jours), chiffré ; OAuth complet reste possible plus tard |
| **D2** | Fiche propriétaire | Créer une table `proprietaires` **minimale** (dédoublonnage d'un propriétaire à plusieurs logements ; identifiant propriétaire demandé par la mission) |
| **D3** | Droits par dossier | Ajouter la **portée « dossiers attribués »** aux droits, valeur par défaut « tous » (aucun impact sur les comptes actuels) |
| **D4** | PDF d'estimation | **Option A** : rendre la page existante en PDF côté serveur (même mise en page) après un test de faisabilité ; repli option B (redessiner avec `pdf-lib`) |
| **D5** | Champs Kommo | L'application **crée les champs manquants** par l'API (simulation d'abord, codes stables) plutôt qu'une saisie manuelle de ~60 champs |
| **D6** | Statut « Envoyée » | L'application en est la référence ; passage *Générée → Envoyée* par le bouton existant ou par le champ Kommo, **tracé comme déclaratif** |
| **D7** | Basculement Meta | Éteindre la réception Meta de l'application **au moment de la mise en service**, conserver l'historique des leads actuels, repointer CPL et alertes sur Kommo |
| **D8** | Passage en Closing | Fait par une **automatisation Kommo** (PS-09 / PS-10) quand la visite est confirmée ; l'application ne déplace pas d'étape |
| **D9** | Reporting | **Stockage analytique minimal** de tous les leads (sans nom ni téléphone) pour des taux de conversion exacts |
| **D10** | Google Calendar | **Compte de service** + calendrier dédié partagé (pas de consentement à renouveler) ; décision finale en Phase 4 |
| **D11** | Déroulé | Phases 1 à 7 telles que décrites, une demande de fusion par phase, livré **désactivé**, tests sur pipeline de test |

## Questions réellement bloquantes

- **Q1 — Compte Kommo.** Quel est votre **plan** actuel (Advanced ou plus est nécessaire pour les webhooks par l'API) ? Êtes-vous **administrateur** (créer une intégration privée et un jeton) ? Peut-on disposer d'un **compte ou d'un pipeline de test** (je ne teste jamais sur vos vrais leads) ? Le pipeline *Perfect Stay — Property Acquisition* et ses champs existent-ils déjà, ou l'application doit-elle les créer (D5) ? *Bloque la Phase 1.*
- **Q2 — Données existantes.** Que devient le CRM actuel : je recommande de **conserver** les prospects actuels tels quels (marqués « historique », non synchronisés) et de ne reprendre dans Kommo que ce que vous désignez. Quels leads historiques (en Closing ou Closed Won) faut-il importer ? *Bloque la Phase 2.*
- **Q3 — Personnes.** Qui peut **valider un logement** en plus de vous ? Qui est l'**Onboarding Manager** (aucune règle d'attribution n'existe aujourd'hui) ? Quels sont les **SDR et le closer** à relier (nom, e-mail Perfect Stay et compte Kommo) ? *Bloque les Phases 2 et 5.*
- **Q4 — Confidentialité des chiffres.** L'estimation client montre la **commission** et le revenu net du propriétaire : confirmez-vous qu'un SDR peut voir ces chiffres (ils figurent dans le document envoyé au propriétaire) tandis que marges, rentabilité et chiffre d'affaires internes lui restent cachés ? *Bloque la Phase 3.*
- **Q5 — Google.** Le closer utilise-t-il un compte **Google Workspace** ou un Gmail personnel ? Souhaitez-vous le calendrier dédié « Perfect Stay — Property Visits » ? *Bloque la Phase 4.*
- **Q6 — Définitions.** « Étage élevé » (ascenseur obligatoire à partir de quel étage ?) : non défini, je n'invente rien. *Non bloquant : renseignable plus tard par le CEO dans le référentiel.*

## Suite

Dès votre validation du plan (et vos réponses à Q1 à Q3 pour démarrer), je lance la **Phase 1** : vérifications sur un compte de test, puis la fondation technique, sans rien activer sur vos données réelles.
