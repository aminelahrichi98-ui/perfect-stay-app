-- ============================================================================
-- Perfect Stay — Marketing : lecture automatique de Meta Ads et « Rapport du matin ».
-- À coller UNE FOIS dans Supabase > SQL Editor > New query, puis « Run » (après le script 0014).
-- Relançable sans danger : n'efface ni ne modifie aucune donnée existante.
-- Les chiffres par publicité et par jour sont rangés dans la table existante « ci_performances »
-- (Creative Intelligence) ; ce script ajoute seulement les informations des publicités (nom, campagne,
-- miniature), le journal des mises à jour et les rapports du matin.
-- Retour arrière : drop table public.meta_rapports, public.meta_synchros, public.meta_annonces;
-- ============================================================================

-- 1. Les publicités vues chez Meta (nom, campagne, ensemble, état, miniature) -----------------
create table if not exists public.meta_annonces (
  meta_ad_id    text primary key check (meta_ad_id ~ '^[0-9]{6,25}$'),
  nom           text not null default '',
  campagne_id   text not null default '',
  campagne_nom  text not null default '',
  ensemble_id   text not null default '',
  ensemble_nom  text not null default '',
  statut        text not null default '',   -- état réel de diffusion donné par Meta (ACTIVE, PAUSED…)
  miniature_url text not null default '' check (miniature_url = '' or miniature_url ~ '^https://'),
  maj_le        timestamptz not null default now()
);
create index if not exists meta_annonces_campagne on public.meta_annonces (campagne_id);

-- 2. Journal des mises à jour (une ligne par lecture de Meta) ---------------------------------
create table if not exists public.meta_synchros (
  id             uuid primary key default gen_random_uuid(),
  debut          timestamptz not null default now(),
  fin            timestamptz,
  statut         text not null default 'en_cours' check (statut in ('en_cours', 'ok', 'partiel', 'erreur')),
  declencheur    text not null default 'cron' check (declencheur in ('cron', 'manuel')),
  du             date,
  au             date,
  lignes         integer not null default 0,
  annonces       integer not null default 0,
  ignorees       integer not null default 0,
  avertissements jsonb not null default '[]',
  erreur         text not null default '',
  created_by     uuid references public.profiles (id) on delete set null
);
create index if not exists meta_synchros_debut on public.meta_synchros (debut desc);

-- 3. Rapports du matin : un par jour, avec les chiffres calculés et le commentaire de Claude ----
create table if not exists public.meta_rapports (
  jour           date primary key,           -- le jour analysé (hier, dans le fuseau du compte publicitaire)
  contenu        jsonb not null,             -- indicateurs calculés par l'application (jamais par l'IA)
  commentaire    jsonb,                      -- commentaire rédigé par Claude à partir de ces indicateurs
  modele         text not null default '',
  commentaire_erreur text not null default '',
  cree_le        timestamptz not null default now(),
  maj_le         timestamptz not null default now()
);

-- 4. Sécurité : lecture avec le droit Marketing ; aucune écriture depuis l'application (côté serveur seulement) ----
alter table public.meta_annonces enable row level security;
alter table public.meta_synchros enable row level security;
alter table public.meta_rapports enable row level security;

do $$
declare t text;
begin
  foreach t in array array['meta_annonces', 'meta_synchros', 'meta_rapports']
  loop
    execute format('drop policy if exists %I on public.%I', t || '_lecture', t);
    execute format($f$create policy %I on public.%I for select to authenticated using (not public.est_prestataire() and public.a_droit('marketing', 'voir'))$f$, t || '_lecture', t);
  end loop;
end $$;
