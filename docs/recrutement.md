# Module Recrutement

Écran interne `/recrutement` (menu : juste après RH). Une seule table : `candidats`.
Le module RH existant (Équipe, Recrutements) n'est pas touché.

## Mise en route (une seule fois)

1. Supabase > SQL Editor > New query : coller `supabase/migrations/0017_recrutement.sql` > Run, puis de la même façon
   `supabase/migrations/0018_recrutement_poste_actuel.sql` (champs « Poste actuel » et « Expérience liée au poste »).
   Les scripts sont relançables sans danger et ne modifient aucune donnée existante.
2. Le compte administrateur voit le module tout de suite. (Pour un autre compte : Paramètres > Utilisateurs >
   droit « Recrutement ».)

Retour arrière : `drop table public.candidats;` (ou, pour la seule 0018 : `alter table public.candidats drop column poste_actuel, drop column experience_poste;`) (le menu disparaît en retirant la ligne `recrutement` de `src/lib/modules.ts`).

## Modifier les listes (tout est dans `src/lib/recrutement.ts`)

| Je veux… | Où |
| --- | --- |
| Ajouter / renommer un poste | `POSTES` : une ligne `{ value: "...", label: "..." }` |
| Changer les étapes d'onboarding d'un poste | `CHECKLISTS` : liste d'étapes `{ id, libelle }` par poste |
| Ajouter la check-list d'un autre poste | `CHECKLISTS.menage` ou `CHECKLISTS.check_in` (vides pour l'instant) |
| Trier les ex æquo du plus récent d'abord | `DATE_RECENTE_D_ABORD = true` |

Règles pour `CHECKLISTS` : l'`id` d'une étape est ce qui est enregistré quand on la coche, il ne faut pas le changer pour
une étape existante (changer le `libelle` est sans risque). Ajouter ou retirer une étape est sans risque : le
« X/Y étapes complétées » ne compte que les étapes qui existent encore. Un poste sans étape affiche
« Pas encore de check-list d'onboarding » sur la ligne d'un recruté.

## Comment ça fonctionne

- **Tri automatique** : candidats actifs d'abord ; parmi eux expérience « oui » d'abord, puis note vocale de 5 à 0, puis
  date d'ajout (le plus ancien d'abord). Les « Recruté » puis les « Refusé » sont en bas de la liste « Tous ».
- **Filtres** : boutons de statut avec compteur (calculé pour le poste choisi) + boutons de poste.
- **Fiche candidat** : nom, téléphone, poste, note vocale, case « a de l'expérience » (sert au tri), puis deux champs
  facultatifs : « Poste actuel » et « Expérience liée au poste » (affichés sous le nom, sur la ligne), et les notes.
- **Statut en 1 clic** : les 5 boutons sont sur chaque ligne ; un bandeau « Annuler » permet de revenir en arrière.
- **WhatsApp** : `https://wa.me/2126XXXXXXXX`. Le numéro est enregistré au format national `06XXXXXXXX`
  (saisie acceptée : `06 12 34 56 78`, `+212 6 12 34 56 78`, `00212…`, `212…`). Mobiles 06/07 et fixes 05. Les numéros
  non marocains sont refusés.
- **Onboarding** : quand un candidat passe à « Recruté », sa check-list s'ouvre ; chaque case cochée est enregistrée
  tout de suite dans la fiche du candidat (colonne `onboarding`, liste des étapes cochées).

## Volontairement absent

Formulaire public de candidature, envoi / lecture des notes vocales, messages automatiques, gestion multi-utilisateurs
dédiée (le module utilise simplement le système de droits déjà en place : l'administrateur y a accès sans rien cocher).

## Fichiers

- `supabase/migrations/0017_recrutement.sql` : table, contraintes, sécurité par droit « Recrutement ».
- `supabase/migrations/0018_recrutement_poste_actuel.sql` : colonnes « poste actuel » et « expérience liée au poste ».
- `src/lib/recrutement.ts` (+ `.test.ts`) : listes, numéros, tri, filtres, progression.
- `src/app/(app)/recrutement/` : `page.tsx`, `candidats.tsx` (écran), `actions.ts` (enregistrements).
- `src/lib/modules.ts`, `src/components/nav.tsx` : entrée de menu.
- `supabase/tests/securite.test.mjs` : contrôles de la table et des droits.
