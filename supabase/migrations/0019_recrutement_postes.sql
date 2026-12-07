-- ============================================================================
-- Perfect Stay — Recrutement : les postes se créent dans l'application, avec leur équipe / pôle.
-- À coller UNE FOIS dans Supabase > SQL Editor > New query, puis « Run » (après les scripts 0017 et 0018).
-- Relançable sans danger : n'efface ni ne modifie aucun candidat.
-- Retour arrière : alter table public.candidats drop constraint candidats_poste_fk;
--                  drop table public.recrutement_postes;
-- ============================================================================

create table if not exists public.recrutement_postes (
  -- Identifiant court et stable (setter, menage, check_in…) : celui enregistré sur chaque candidat. Il ne change jamais.
  code        text primary key check (code ~ '^[a-z0-9_]{1,60}$'),
  nom         text not null check (length(trim(nom)) > 0),
  -- Équipe / pôle (la liste des pôles est dans le code : src/lib/modules.ts)
  pole        text not null check (length(trim(pole)) > 0),
  created_at  timestamptz not null default now()
);

-- Les trois postes déjà utilisés jusqu'ici (le pôle se corrige ensuite depuis l'application)
insert into public.recrutement_postes (code, nom, pole) values
  ('setter',   'Setter',   'Sales / CRM'),
  ('menage',   'Ménage',   'Opérations'),
  ('check_in', 'Check-in', 'Opérations')
on conflict (code) do nothing;

-- Un poste qui a encore des candidats ne peut pas être supprimé
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'candidats_poste_fk') then
    alter table public.candidats
      add constraint candidats_poste_fk foreign key (poste) references public.recrutement_postes (code) on update cascade on delete restrict;
  end if;
end $$;

-- Sécurité : même droit « Recrutement » que les candidats ; jamais pour un prestataire
alter table public.recrutement_postes enable row level security;

drop policy if exists recrutement_postes_lecture on public.recrutement_postes;
create policy recrutement_postes_lecture on public.recrutement_postes for select to authenticated
  using (not public.est_prestataire() and public.a_droit('recrutement', 'voir'));
drop policy if exists recrutement_postes_ajout on public.recrutement_postes;
create policy recrutement_postes_ajout on public.recrutement_postes for insert to authenticated
  with check (not public.est_prestataire() and public.a_droit('recrutement', 'modifier'));
drop policy if exists recrutement_postes_modification on public.recrutement_postes;
create policy recrutement_postes_modification on public.recrutement_postes for update to authenticated
  using (not public.est_prestataire() and public.a_droit('recrutement', 'modifier'))
  with check (not public.est_prestataire() and public.a_droit('recrutement', 'modifier'));
drop policy if exists recrutement_postes_suppression on public.recrutement_postes;
create policy recrutement_postes_suppression on public.recrutement_postes for delete to authenticated
  using (not public.est_prestataire() and public.a_droit('recrutement', 'modifier'));
