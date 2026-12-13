# Marketing : Meta Ads et « Rapport du matin »

Chaque matin, l'application lit votre compte publicitaire Meta (**lecture seule**), range les chiffres par publicité et par jour,
calcule les indicateurs, puis demande à Claude un commentaire en français. Le résultat s'affiche en haut de la page **Marketing**
(bloc « Rapport du matin ») et en détail dans l'onglet **Marketing > Meta Ads**.

Le rapport contient : leads et dépenses de la veille (avec comparaison à l'avant-veille), coût par lead (CPL) et position par rapport
au CPL cible, bilan des 7 derniers jours, budget du mois consommé, alertes, **les créatives qui convertissent le mieux**
(7 jours, avec leur image), et le commentaire de Claude (à retenir / à surveiller / suggestions à valider).

## Mise en route (une seule fois)

1. **Base de données** : Supabase > SQL Editor > New query : coller `supabase/migrations/0020_meta_ads.sql` > Run (relançable sans danger).
2. **Jeton Meta en lecture seule** : suivre le guide « Comment connecter Meta Ads » de l'onglet Marketing > Meta Ads (utilisateur système
   « Perfect Stay lecture », accès au compte publicitaire limité à « Afficher les performances », jeton avec la seule permission `ads_read`).
3. **Vercel** > Settings > Environment Variables (Production) :
   - `META_ADS_ACCESS_TOKEN` : le jeton (jamais dans le code ni dans une conversation) ;
   - `META_AD_ACCOUNT_ID` : le numéro du compte publicitaire (avec ou sans `act_`) ;
   - facultatifs : `META_GRAPH_VERSION` (par défaut `v26.0`), `MARKETING_IA_MODELE` (par défaut `claude-sonnet-5-5`).
   `ANTHROPIC_API_KEY` (déjà utilisée par l'Estimateur) sert au commentaire de Claude ; `CRON_SECRET` (déjà en place) protège la tâche planifiée.
4. **Redeploy** (Deployments > Redeploy) : une variable n'est lue que par les déploiements créés après son ajout.
5. Marketing > Meta Ads > **Tester la connexion** (étape par étape, avec le détail exact de la réponse de Meta en cas de refus), puis **Actualiser maintenant**.

La mise à jour automatique tourne ensuite **chaque jour à 5 h UTC** (6 h au Maroc hors Ramadan), via `vercel.json` (`/api/cron/meta`).

## Ce qui est lu, et où c'est rangé

- Chiffres par publicité et par jour des **14 derniers jours** (relus à chaque mise à jour : les leads qui arrivent avec retard se corrigent) :
  dépenses, impressions, clics sur un lien, leads. Ils sont écrits dans **`ci_performances`**, la table de Creative Intelligence : les écrans
  Performances et Décisions s'appuient donc aussi sur les chiffres automatiques. Une ligne par publicité et par jour : relancer ne double jamais une dépense.
- Si une période **importée à la main (CSV)** recouvre déjà ces jours, les lignes automatiques correspondantes sont ignorées (et signalées) : la règle
  existante « jamais deux fois la même dépense » est respectée.
- Informations des publicités (nom, campagne, ensemble, état de diffusion, image) : table `meta_annonces`. Rapports du matin : `meta_rapports`.
  Journal des mises à jour (réussies, avec avertissements, en échec) : `meta_synchros`, visible dans l'onglet Meta Ads.
- **« Lead »** : on compte le type d'action Meta « leads des formulaires Meta » (`onsite_conversion.lead_grouped`), à défaut le total `lead`.
  Jamais les deux ensemble. Le test de connexion affiche tous les types reçus pour vérifier ce qui est compté.
- Le jour « hier » et le découpage des journées suivent le **fuseau du compte publicitaire**. La **devise** est celle du compte : si elle diffère de
  celle des réglages de Creative Intelligence, les comparaisons au CPL cible sont désactivées et une alerte le dit.
- Les seuils (CPL cible, minimum de leads et d'impressions, tolérance, budget mensuel) sont ceux des **réglages de Creative Intelligence**.
  Le CPL cible reste « à confirmer » tant que vous ne l'avez pas confirmé là-bas.
- Alerte « écart avec le CRM » : leads annoncés par Meta sur 7 jours comparés aux leads « Meta » reçus dans le CRM (peut révéler un problème de
  réception des leads ; peut aussi venir de leads du site comptés par Meta mais absents du CRM).

## Sécurité et fiabilité

- **Lecture seule** : l'application n'émet que des requêtes GET vers Meta (testé). Aucune création, modification, pause ni dépense.
  Les suggestions de Claude ne sont jamais appliquées.
- Le jeton ne quitte jamais le serveur et n'apparaît dans aucun message d'erreur ; les erreurs de Meta sont expliquées en français avec leur code.
- Claude ne reçoit que les **chiffres déjà calculés** (pas de données brutes, pas d'adresse d'image, pas d'identifiant) ; les noms de publicités sont traités
  comme des données, jamais comme des instructions. Si Claude est indisponible, le rapport s'affiche avec ses chiffres et sans commentaire.
- Si la lecture de Meta échoue (jeton expiré, limite de requêtes…), les chiffres précédents restent affichés et la page prévient quand la dernière
  mise à jour réussie a plus de 36 heures. Une mise à jour manuelle est limitée à une toutes les 2 minutes.
- Seuls les utilisateurs ayant le droit **Marketing** voient ces écrans (règles de sécurité de la base) ; l'écriture se fait uniquement côté serveur.

## Coût

Meta : gratuit. Claude : de l'ordre du centime par rapport (modèle économique, quelques milliers de jetons). Aucun autre service payant.

## Retour arrière

Retirer la ligne `/api/cron/meta` de `vercel.json` arrête les mises à jour. Pour retirer les tables : `drop table public.meta_rapports, public.meta_synchros, public.meta_annonces;`
(les lignes déjà rangées dans `ci_performances` sont des chiffres réels de Meta : elles restent, comme tout import).

## Limites connues

- Les appels à l'API de Meta n'ont pas pu être testés en réel depuis l'environnement de développement (accès réseau à Meta bloqué) : le client est testé avec
  un faux serveur Meta, et le bouton « Tester la connexion » sert de vérification en conditions réelles (type d'action « lead », devise, fuseau, images).
- Les images viennent de Meta (adresses renouvelées à chaque mise à jour) ; une publicité sans image affiche un repère gris.
- Pas encore de fréquence ni de portée, ni de détail par placement ou par audience : à ajouter si besoin.

## Fichiers

- `supabase/migrations/0020_meta_ads.sql` · `vercel.json` · `.env.example`
- `src/lib/meta-ads.ts` : calculs (leads, indicateurs, classements, alertes, consigne de Claude) · `src/lib/meta-ads-api.ts` : client Meta en lecture seule
- `src/lib/meta-ads-serveur.ts` : mise à jour et test de connexion · `src/lib/meta-ads-ia.ts` : commentaire de Claude
- `src/app/api/cron/meta/route.ts` : tâche planifiée · `src/app/(app)/marketing/` : `rapport-matin.tsx` (bloc de la page Marketing), `meta/` (onglet Meta Ads)
- Tests : `src/lib/meta-ads.test.ts`, `src/lib/meta-ads-api.test.ts`, `supabase/tests/securite.test.mjs`
