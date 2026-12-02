# Estimateur v2 — Perfect Stay

Estimations locatives fondées sur des données de marché **validées par un humain**, liées au CRM,
avec un document client de 3 pages au maximum.

## 1. Organisation

| Écran | Adresse | Rôle |
|---|---|---|
| Tableau de bord | `/estimateur` | Compteurs (créées, envoyées, brouillons), segments disponibles ou à actualiser, dernières estimations |
| Nouvelle estimation | `/estimateur/nouvelle` | Parcours en 6 étapes : propriétaire (CRM) → logement → données de marché → finances → personnalisation → aperçu |
| Historique | `/estimateur/historique` | Filtres, statuts, ouvrir / modifier un brouillon / nouvelle version / dupliquer / archiver |
| Base marché | `/estimateur/marche` | Segments PriceLabs, import de rapports PDF ou de captures, validation, versions, comparables, quartiers et alias |
| Suivi | `/estimateur/suivi` | Temps de création, taux d'envoi, conversions en rendez-vous et mandats, par commercial, quartier et modèle |
| Paramètres | `/estimateur/parametres` | Financiers, commerciaux, document, données/IA, offres, témoignages (modifiables par un administrateur) |
| Document | `/estimation/[id]` | Ancien modèle (4 pages) pour les estimations existantes, nouveau modèle (3 pages) pour les autres |

Dans la fiche d'un prospect (`/crm/[id]`) : sections **Logements** et **Estimations locatives**.

## 2. Règles de fiabilité appliquées

- Une valeur absente reste `null` (« non renseigné »), jamais 0.
- L'IA **recopie** le texte des captures ; la conversion en nombres est faite par l'application (`src/lib/marche/nombres.ts`, testée).
  Une valeur douteuse (« 1?9 0?6 », « ~10 000 », « 3+ », « 0,68 » sans %) n'est pas convertie.
- Aucune valeur n'est reconstituée à partir d'un graphique ; aucun lien n'est reconstruit.
- Le texte des captures est traité comme une donnée : une consigne écrite dans une capture est signalée, jamais suivie.
- Rien ne devient actif sans validation humaine. Chaque validation crée une **nouvelle version** ; une version validée
  n'est jamais modifiée (contrôlé par la base). Les estimations gardent la version utilisée (instantané figé).
- Studio et 1 chambre sont des segments différents. Un regroupement (« 2 à 3 chambres ») n'existe que s'il vient de PriceLabs.
- Pas d'approximation silencieuse : un autre quartier ou un autre nombre de chambres doit être confirmé explicitement et
  apparaît dans la méthodologie du document.
- Scénario central : valeur de la source si elle existe (avec sa nature : médiane, moyenne…), sinon moyenne du bas et du haut,
  **signalée comme calculée** (jamais présentée comme une médiane).
- Formule initiale : 18 % de frais de plateforme puis 20 % de commission (le propriétaire garde 65,6 %). Tous les taux, la TVA,
  la base de commission, le ménage et les arrondis sont des paramètres.
- Comparaison longue durée : seulement avec un loyer renseigné (source et date affichées) ; pas de pourcentage si le loyer est 0 ;
  si la longue durée rapporte plus, le document le dit.
- Témoignages : seuls ceux marqués « vérifiés » peuvent apparaître. Offres : seulement si actives, dans leurs dates et choisies.
- « Envoyée » est une action explicite (télécharger ou ouvrir WhatsApp ne suffit pas). L'ouverture du PDF n'est pas suivie.
- L'estimateur ne change **jamais** l'étape commerciale du prospect. La fiche logement du CRM n'est mise à jour que par le bouton
  « Enregistrer dans la fiche CRM ».

## 3. Configuration

### Base de données
Coller `supabase/migrations/0015_estimateur_v2.sql` dans Supabase > SQL Editor, puis « Run » (relançable sans danger).

### Lecture automatique des rapports PriceLabs (facultatif)
Quand un PDF ou une capture est envoyé dans « Base marché », la page de validation lance la lecture toute seule
(30 s à 2 min) puis affiche les valeurs à vérifier. Rien n'est enregistré avant validation humaine.

Activation (une fois) :
1. Créer un compte sur console.anthropic.com, ajouter du crédit (Plans & Billing, paiement à l'usage, distinct de l'abonnement
   Claude) et créer une clé (API Keys).
2. Vercel > Settings > Environment Variables : nom **`ANTHROPIC_API_KEY`**, valeur = la clé, environnement Production
   (jamais dans le code ni dans une conversation).
3. Relancer un déploiement (Deployments > Redeploy) : une variable n'est lue que par les déploiements créés après son ajout.
4. Estimateur > Paramètres > « Tester la lecture automatique » : un PDF de démonstration est lu et les chiffres sont comparés
   (coût : quelques centimes). Le résultat indique si tout fonctionne ou la cause exacte (clé refusée, crédit épuisé,
   modèle inconnu, lecture infidèle…).

Si la page Paramètres dit que la clé est absente alors qu'elle est dans Vercel, ouvrir « Ce que le serveur voit »
(administrateur) : il indique l'environnement (production ou aperçu), le projet et la version déployée, l'état de la clé
(introuvable, vide, présente avec sa longueur) et les variables au nom proche (faute de frappe). Causes fréquentes :
variable ajoutée dans un autre projet Vercel, non cochée pour Production, ou ajoutée après le dernier déploiement
(refaire Redeploy). La valeur de la clé n'est jamais affichée.

Format de réponse : l'IA répond en JSON simple (modèle à remplir donné dans la consigne), et c'est l'application qui le
vérifie (`src/lib/marche/ia/format-json.ts`) : JSON extrait même entouré de texte, champs oubliés complétés par des valeurs
vides, nombres convertis, validation par le schéma ; si la réponse n'est pas conforme, UNE demande de correction (structure
seulement, le document n'est pas renvoyé). La « sortie structurée » imposée par le service n'est pas utilisée : il refuse ce
formulaire (« compiled grammar is too large »).

Détails :
- `ESTIMATEUR_IA_FOURNISSEUR` (vide = « claude ») : `claude` (par défaut). Modèle : paramètre « Modèle d'IA » (`claude-opus-5-5` par défaut).
- Repli côté serveur activé : si le modèle principal décline une requête, l'API la relance sur le modèle de repli recommandé
  (signalé dans les avertissements). Si le service refuse cette option, la lecture est refaite sans elle (le test le signale).
- Délai global 4 min 30 s (la route serveur dure 5 min au plus). Pas de relance automatique après un échec : l'erreur est
  mémorisée et la lecture se relance à la main (« Lire les fichiers avec l'IA »).
- Les fichiers ajoutés à un import encore vierge sont lus automatiquement ; s'il contient déjà des valeurs (lues ou saisies),
  rien n'est écrasé sans confirmation.
- Sans clé : l'import fonctionne (les fichiers servent de sources) et les valeurs se saisissent à la main.
- Seuls les fichiers sources (et la description publique du segment attendu) sont envoyés : aucune donnée de propriétaire.
- Coût indicatif : de quelques dizaines de centimes par rapport PDF (selon le nombre de pages).

Architecture : `src/lib/marche/ia/fournisseur.ts` (contrat indépendant du fournisseur), `claude.ts` (adaptateur),
`consignes.ts` (consignes), `test-lecture.ts` (test de lecture), `src/app/api/estimateur/extraction/route.ts` (route serveur).

### Sources acceptées
Rapports PDF exportés de PriceLabs (30 pages au maximum, sans mot de passe) et captures PNG, JPEG ou WEBP : 15 Mo par fichier,
10 fichiers par import. Le format est vérifié d'après le contenu réel du fichier. Une lecture par l'IA accepte au total 24 Mo
et 100 pages. Les PDF sont envoyés tels quels au service d'IA (texte et pages), les images sont redimensionnées.
Script à appliquer après le 0015 : `supabase/migrations/0016_estimateur_pdf.sql`.

### Stockage
Dossier privé `marche` (sources et photos de comparables) : 15 Mo par fichier, PDF/PNG/JPEG/WEBP (photos de comparables :
images uniquement), contenu vérifié par le serveur. Photos des logements : dossier privé `estimations` (existant).

## 4. Tests
- `npm test` : lecture des nombres, extraction (test 10), recherche de segments (tests 3 et 4), calcul (tests 5 et 6),
  versions (test 8), suivi, formulaire du site.
- `npm run test:sql` : droits, versions figées, estimations figées après validation, historique non supprimable (tests 7, 8, 11).

## 5. Retour arrière

Le code peut être ramené à la version précédente par un « revert » du merge. Les données ne sont pas touchées.

Retirer la structure de la base (**destructif : efface les données de marché, les logements des prospects et les estimations
du nouveau modèle** — à ne faire qu'après export et avec accord) :

```sql
-- 1. Estimations du nouveau modèle (les anciennes, modèle v1, sont conservées)
delete from public.estimations where modele_document = 'v2';
-- 2. Nouvelles tables
drop table if exists public.estimation_evenements, public.estimateur_temoignages, public.estimateur_offres,
  public.estimateur_parametres, public.marche_comparables, public.marche_versions, public.marche_captures,
  public.marche_imports, public.marche_segments, public.marche_alias, public.marche_quartiers, public.crm_biens cascade;
-- 3. Colonnes ajoutées aux estimations
drop trigger if exists estimations_figee on public.estimations;
drop trigger if exists estimations_touch on public.estimations;
drop function if exists public.estimation_figee(), public.marche_version_figee();
alter table public.estimations drop constraint if exists estimations_statut_check, drop constraint if exists estimations_modele_check,
  drop constraint if exists estimations_version_check;
alter table public.estimations drop column if exists lead_id, drop column if exists bien_id, drop column if exists statut,
  drop column if exists modele_document, drop column if exists numero_version, drop column if exists racine_id,
  drop column if exists segment_version_id, drop column if exists snapshot, drop column if exists validee_le,
  drop column if exists envoyee_le, drop column if exists archivee_le, drop column if exists duree_creation_s, drop column if exists updated_at;
drop policy if exists estimations_modification on public.estimations;
drop policy if exists estimations_suppression on public.estimations;
create policy estimations_suppression on public.estimations for delete to authenticated using (public.est_admin());
```
Le dossier de stockage `marche` se supprime depuis Supabase > Storage après l'avoir vidé.
Le script 0016 n'a pas besoin de retour arrière séparé (il ne fait qu'élargir les formats acceptés).
