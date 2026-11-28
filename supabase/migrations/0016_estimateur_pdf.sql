-- ============================================================================
-- Perfect Stay — Estimateur : accepter les rapports PDF PriceLabs comme sources
-- (en plus des captures PNG, JPEG, WEBP). À coller APRÈS le script 0015 dans
-- Supabase > SQL Editor, puis « Run ». Relançable sans danger, aucune donnée modifiée.
-- ============================================================================

alter table public.marche_captures drop constraint if exists marche_captures_type_mime_check;
alter table public.marche_captures add constraint marche_captures_type_mime_check
  check (type_mime in ('image/png', 'image/jpeg', 'image/webp', 'application/pdf'));

-- Stockage privé « marche » : 15 Mo par fichier, PDF ou images
update storage.buckets
set file_size_limit = 15728640,
    allowed_mime_types = array['image/png', 'image/jpeg', 'image/webp', 'application/pdf']
where id = 'marche';
