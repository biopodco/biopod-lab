-- ═══════════════════════════════════════════════════════════════════════════
--  BIOPOD Lab · configurator v2 beta · research + gallery tables
--
--  Run once in the Supabase SQL editor of the EXISTING project.
--  Creates NEW tables only, all prefixed lab_. It does not modify, rename or
--  query any existing table, policy or function. The only shared object it
--  touches is in STEP 3 (optional): adding lab_gallery_entries to the
--  realtime publication so the gallery updates live.
--
--  Access model (RLS):
--    public (anon) key  → INSERT into lab_sessions, lab_events,
--                         lab_gallery_entries; SELECT lab_gallery_entries only.
--                         Never UPDATE or DELETE anything.
--    admin (logged in, email listed in lab_admins)
--                       → SELECT everything, DELETE gallery entries.
-- ═══════════════════════════════════════════════════════════════════════════

begin;

-- ── STEP 1 · tables ───────────────────────────────────────────────────────

-- Who may log in to /gallery?admin=1. Not readable or writable with the
-- public key; add rows here in the SQL editor (see STEP 2).
create table public.lab_admins (
  email          text primary key,
  created_at     timestamptz not null default now(),
  schema_version int not null default 1
);

-- One row per configurator visit. Anonymous: random id, coarse device info.
create table public.lab_sessions (
  id             uuid primary key,                 -- random, generated in the browser
  created_at     timestamptz not null default now(),   -- server clock (upload time)
  started_at     timestamptz,                      -- browser clock
  app_version    text,
  site           text,
  device         jsonb,                            -- screen size, touch/mouse, browser family
  schema_version int not null default 1,
  constraint lab_sessions_device_size check (pg_column_size(device) < 4000)
);

-- Interaction events, uploaded in small batches (one row per batch).
-- events = [{ "t": ms since session start, "type": "...", ...details }]
create table public.lab_events (
  id             uuid primary key,                 -- batch id (makes retries idempotent)
  session_id     uuid not null references public.lab_sessions (id),
  seq            int  not null,                    -- batch order within the session
  created_at     timestamptz not null default now(),
  event_count    int  not null,
  events         jsonb not null,
  schema_version int not null default 1,
  constraint lab_events_size check (pg_column_size(events) < 500000)
);
create index lab_events_session_seq_idx on public.lab_events (session_id, seq);

-- Shared pods. Parameters only (no meshes): the gallery rebuilds each pod.
create table public.lab_gallery_entries (
  id                    uuid primary key,          -- generated in the browser
  gallery_number        bigint generated always as identity unique,  -- "No. 07"
  created_at            timestamptz not null default now(),
  shared_at             timestamptz,               -- browser clock
  session_id            uuid references public.lab_sessions (id),
  app_version           text,
  site                  text not null,
  plant_scientific_name text,
  plant_common_name     text,
  wetland_status        text,
  design                jsonb not null,            -- all morphology / planter / site settings
  results               jsonb not null,            -- % submerged, cup depth, volume …
  schema_version        int not null default 1,
  constraint lab_gallery_design_size  check (pg_column_size(design)  < 20000),
  constraint lab_gallery_results_size check (pg_column_size(results) < 20000)
);
create index lab_gallery_number_idx on public.lab_gallery_entries (gallery_number desc);

-- ── privileges: belt and braces on top of RLS ─────────────────────────────
revoke all on public.lab_admins from anon, authenticated;
grant select on public.lab_admins to authenticated;              -- RLS: own row only

revoke all on public.lab_sessions, public.lab_events, public.lab_gallery_entries from anon, authenticated;
grant insert         on public.lab_sessions, public.lab_events, public.lab_gallery_entries to anon, authenticated;
grant select         on public.lab_gallery_entries to anon, authenticated;
grant select         on public.lab_sessions, public.lab_events to authenticated;   -- RLS: admins only
grant delete         on public.lab_gallery_entries to authenticated;                -- RLS: admins only

-- ── row level security ────────────────────────────────────────────────────
alter table public.lab_admins          enable row level security;
alter table public.lab_sessions        enable row level security;
alter table public.lab_events          enable row level security;
alter table public.lab_gallery_entries enable row level security;

-- lab_admins: a logged-in user can see only their own row (used by the
-- admin checks below). No insert/update/delete policies → SQL editor only.
create policy lab_admins_read_own on public.lab_admins
  for select to authenticated
  using (email = (auth.jwt() ->> 'email'));

-- Visitors (anon) and logged-in users may add rows; nobody may update.
create policy lab_sessions_insert on public.lab_sessions
  for insert to anon, authenticated with check (true);
create policy lab_events_insert on public.lab_events
  for insert to anon, authenticated with check (true);
create policy lab_gallery_insert on public.lab_gallery_entries
  for insert to anon, authenticated with check (true);

-- The gallery is public.
create policy lab_gallery_read on public.lab_gallery_entries
  for select to anon, authenticated using (true);

-- Session and event data: admins only.
create policy lab_sessions_admin_read on public.lab_sessions
  for select to authenticated
  using (exists (select 1 from public.lab_admins a where a.email = (auth.jwt() ->> 'email')));
create policy lab_events_admin_read on public.lab_events
  for select to authenticated
  using (exists (select 1 from public.lab_admins a where a.email = (auth.jwt() ->> 'email')));

-- Only admins may delete gallery entries.
create policy lab_gallery_admin_delete on public.lab_gallery_entries
  for delete to authenticated
  using (exists (select 1 from public.lab_admins a where a.email = (auth.jwt() ->> 'email')));

commit;

-- ── STEP 2 · your admin account ───────────────────────────────────────────
-- Replace with the email of the Supabase Auth user you will log in with
-- (Authentication → Users). Run after STEP 1.
insert into public.lab_admins (email) values ('YOUR-ADMIN-EMAIL@example.com');

-- ── STEP 3 · live gallery updates (optional, recommended) ─────────────────
-- Adds ONLY lab_gallery_entries to Supabase's realtime publication; other
-- tables in the publication are unaffected. Without it the gallery still
-- works, refreshing every 15 s instead of instantly.
alter publication supabase_realtime add table public.lab_gallery_entries;
