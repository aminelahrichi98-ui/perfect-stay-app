-- ============================================================================
-- Perfect Stay — Recrutement : « Poste actuel » et « Expérience liée au poste » du candidat.
-- À coller UNE FOIS dans Supabase > SQL Editor > New query, puis « Run ».
-- (À faire après le script 0017.) Relançable sans danger : n'efface ni ne modifie aucun candidat.
-- Retour arrière : alter table public.candidats drop column poste_actuel, drop column experience_poste;
-- ============================================================================

alter table public.candidats add column if not exists poste_actuel text not null default '';
alter table public.candidats add column if not exists experience_poste text not null default '';
