-- ============================================================================
-- Perfect Stay — Module « Recrutement » : une seule table « candidats ».
-- À coller UNE FOIS dans Supabase > SQL Editor > New query, puis « Run ».
-- Relançable sans danger. N'efface et ne modifie aucune donnée existante.
-- Retour arrière : drop table public.candidats;
-- ============================================================================

create table if not exists public.candidats (
  id          uuid primary key default gen_random_uuid(),
  nom         text not null check (length(trim(nom)) > 0),
  -- Numéro marocain enregistré au format national 06XXXXXXXX (le lien WhatsApp en déduit 2126XXXXXXXX)
  telephone   text not null check (telephone ~ '^0[5-7][0-9]{8}$'),
  -- Poste : pas de contrainte ici, la liste (Setter, Ménage, Check-in…) se modifie dans le code (src/lib/recrutement.ts)
  poste       text not null check (length(trim(poste)) > 0),
  note_vocale integer not null default 0 check (note_vocale between 0 and 5),
  experience  boolean not null default false,
  statut      text not null default 'nouveau' check (statut in ('nouveau', 'a_rappeler', 'entretien', 'refuse', 'recrute')),
  notes       text not null default '',
  -- Check-list d'onboarding d'un candidat recruté : identifiants des étapes cochées (les modèles par poste sont dans le code)
  onboarding  jsonb not null default '[]' check (jsonb_typeof(onboarding) = 'array'),
  date_ajout  timestamptz not null default now()
);
create index if not exists candidats_statut on public.candidats (statut);

-- Sécurité : droit « Recrutement » (Voir / Modifier), comme les autres modules ; jamais pour un prestataire
alter table public.candidats enable row level security;

drop policy if exists candidats_lecture on public.candidats;
create policy candidats_lecture on public.candidats for select to authenticated
  using (not public.est_prestataire() and public.a_droit('recrutement', 'voir'));
drop policy if exists candidats_ajout on public.candidats;
create policy candidats_ajout on public.candidats for insert to authenticated
  with check (not public.est_prestataire() and public.a_droit('recrutement', 'modifier'));
drop policy if exists candidats_modification on public.candidats;
create policy candidats_modification on public.candidats for update to authenticated
  using (not public.est_prestataire() and public.a_droit('recrutement', 'modifier'))
  with check (not public.est_prestataire() and public.a_droit('recrutement', 'modifier'));
drop policy if exists candidats_suppression on public.candidats;
create policy candidats_suppression on public.candidats for delete to authenticated
  using (not public.est_prestataire() and public.a_droit('recrutement', 'modifier'));
