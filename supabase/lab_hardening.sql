-- ═══════════════════════════════════════════════════════════════════════════
--  BIOPOD Lab · hardening (run AFTER lab_schema.sql)
--
--  Touches ONLY the lab_ tables. Adds:
--    1. check constraints on lab_gallery_entries (ranges = configurator sliders)
--    2. tighter payload caps on lab_gallery_entries / lab_events / lab_sessions
--    3. database-side rate limits (BEFORE INSERT triggers):
--         lab_gallery_entries  ≤ 20 per minute overall, ≤ 1 per minute per session
--         lab_events           ≤ 30 batches per minute and ≤ 2000 batches per session
--         lab_sessions         ≤ 120 new sessions per minute overall
--  New objects are all prefixed lab_: three trigger functions and their triggers.
--  Rejections raise SQLSTATE 'LR429' (rate limit) or a check violation (23514);
--  the app shows a friendly message and does not retry them.
--
--  Constraints are added NOT VALID: they apply to every new row, but rows
--  already in the table (e.g. test data) are not re-checked. To check old rows
--  too, run the optional VALIDATE block at the end.
-- ═══════════════════════════════════════════════════════════════════════════

begin;

-- ── 1 · gallery entries: required fields and allowed values ───────────────
alter table public.lab_gallery_entries
  add constraint lab_gallery_required check (
        session_id is not null
    and plant_scientific_name is not null
    and plant_common_name is not null
    and wetland_status is not null
    and shared_at is not null
    and app_version is not null
  ) not valid,
  add constraint lab_gallery_wetland_status check (wetland_status in ('OBL', 'FACW', 'FAC')) not valid,
  add constraint lab_gallery_text_lengths check (
        char_length(site) <= 100
    and char_length(plant_scientific_name) <= 200
    and char_length(plant_common_name) <= 200
    and char_length(app_version) <= 64
  ) not valid,
  -- shared_at (browser clock) must be roughly "now"
  add constraint lab_gallery_shared_at_sane check (
    shared_at between created_at - interval '2 days' and created_at + interval '1 hour'
  ) not valid;

-- Design parameters, each within its configurator slider range.
-- (A non-numeric value fails the cast and is rejected as well.)
alter table public.lab_gallery_entries
  add constraint lab_gallery_design_shape check (
        jsonb_typeof(design) = 'object'
    and jsonb_typeof(design -> 'morph') = 'object'
    and jsonb_typeof(design -> 'planter') = 'object'
    and jsonb_typeof(design -> 'plant') = 'object'
  ) not valid,
  add constraint lab_gallery_morph_ranges check (
        (design #>> '{morph,m}')::numeric          between 1   and 12
    and (design #>> '{morph,m}')::numeric          = trunc((design #>> '{morph,m}')::numeric)
    and (design #>> '{morph,n1}')::numeric         between 0.1 and 5
    and (design #>> '{morph,n2}')::numeric         between 0.1 and 5
    and (design #>> '{morph,n3}')::numeric         between 0.1 and 5
    and (design #>> '{morph,stretchX}')::numeric   between 0.3 and 2.5
    and (design #>> '{morph,stretchY}')::numeric   between 0.3 and 2.5
    and (design #>> '{morph,flatTop}')::numeric    between 0   and 1
    and (design #>> '{morph,flatBottom}')::numeric between 0   and 1
  ) not valid,
  add constraint lab_gallery_planter_ranges check (
        jsonb_typeof(design #> '{planter,manual}') = 'boolean'
    and (design #>> '{planter,count}')::numeric  between 0 and 12
    and (design #>> '{planter,count}')::numeric  = trunc((design #>> '{planter,count}')::numeric)
    and (design #>> '{planter,radius}')::numeric between 0 and 0.10   -- m (slider 1–10 cm; auto seed may be < 1 cm)
    and (design #>> '{planter,depth}')::numeric  between 0 and 0.50   -- m (≤ pod height at max stretch)
  ) not valid,
  add constraint lab_gallery_site_ranges check (
        (design ->> 'salinity')::numeric    between 0 and 40
    and (design ->> 'saturation')::numeric  between 0 and 1
    and (design ->> 'myceliumIdx')::numeric in (0, 1, 2)
  ) not valid,
  add constraint lab_gallery_plant_matches check (
        design #>> '{plant,scientific_name}' = plant_scientific_name
    and design #>> '{plant,indicator}'       = wetland_status
  ) not valid,
  add constraint lab_gallery_results_ranges check (
        jsonb_typeof(results) = 'object'
    and (results ->> 'percent_submerged')::numeric between 0 and 100
  ) not valid;

-- ── 2 · payload caps (bytes) ──────────────────────────────────────────────
alter table public.lab_gallery_entries
  add constraint lab_gallery_design_small  check (pg_column_size(design)  < 4000) not valid,
  add constraint lab_gallery_results_small check (pg_column_size(results) < 2000) not valid;
alter table public.lab_events
  add constraint lab_events_batch_small check (pg_column_size(events) < 200000 and event_count between 1 and 3000) not valid;
alter table public.lab_sessions
  add constraint lab_sessions_text_lengths check (char_length(coalesce(app_version, '')) <= 64
                                              and char_length(coalesce(site, '')) <= 100) not valid;

-- ── 3 · rate limits ───────────────────────────────────────────────────────
-- SECURITY DEFINER so the counts see all rows (the public key cannot read
-- sessions/events); search_path pinned for safety. An advisory lock per table
-- serialises concurrent inserts so two requests cannot both slip under a cap.

create function public.lab_gallery_rate_limit() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform pg_advisory_xact_lock(hashtext('lab_gallery_entries'));
  if (select count(*) from public.lab_gallery_entries
      where created_at > now() - interval '1 minute') >= 20 then
    raise exception 'Gallery rate limit: too many shares in the last minute'
      using errcode = 'LR429', hint = 'gallery_busy';
  end if;
  if exists (select 1 from public.lab_gallery_entries
             where session_id = new.session_id and created_at > now() - interval '1 minute') then
    raise exception 'Gallery rate limit: one share per minute per session'
      using errcode = 'LR429', hint = 'session_limit';
  end if;
  return new;
end $$;

create function public.lab_events_rate_limit() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform pg_advisory_xact_lock(hashtext('lab_events:' || new.session_id::text));
  if (select count(*) from public.lab_events
      where session_id = new.session_id and created_at > now() - interval '1 minute') >= 30 then
    raise exception 'Event rate limit for this session'
      using errcode = 'LR429', hint = 'events_rate';
  end if;
  if (select count(*) from public.lab_events where session_id = new.session_id) >= 2000 then
    raise exception 'Event cap reached for this session'
      using errcode = 'LR429', hint = 'events_cap';
  end if;
  return new;
end $$;

create function public.lab_sessions_rate_limit() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform pg_advisory_xact_lock(hashtext('lab_sessions'));
  if (select count(*) from public.lab_sessions
      where created_at > now() - interval '1 minute') >= 120 then
    raise exception 'Session rate limit'
      using errcode = 'LR429', hint = 'sessions_rate';
  end if;
  return new;
end $$;

-- the functions are only meant to run as triggers
revoke all on function public.lab_gallery_rate_limit()  from public, anon, authenticated;
revoke all on function public.lab_events_rate_limit()   from public, anon, authenticated;
revoke all on function public.lab_sessions_rate_limit() from public, anon, authenticated;

create trigger lab_gallery_rate_limit  before insert on public.lab_gallery_entries
  for each row execute function public.lab_gallery_rate_limit();
create trigger lab_events_rate_limit   before insert on public.lab_events
  for each row execute function public.lab_events_rate_limit();
create trigger lab_sessions_rate_limit before insert on public.lab_sessions
  for each row execute function public.lab_sessions_rate_limit();

-- speeds up the per-minute counts
create index if not exists lab_gallery_created_idx  on public.lab_gallery_entries (created_at);
create index if not exists lab_gallery_session_idx  on public.lab_gallery_entries (session_id, created_at);
create index if not exists lab_sessions_created_idx on public.lab_sessions (created_at);
create index if not exists lab_events_session_created_idx on public.lab_events (session_id, created_at);

commit;

-- ── optional · check rows that already exist ──────────────────────────────
-- Each statement fails (harmlessly) if an old row breaks that rule; delete or
-- fix those rows first if you want every constraint fully validated.
-- alter table public.lab_gallery_entries validate constraint lab_gallery_required;
-- alter table public.lab_gallery_entries validate constraint lab_gallery_wetland_status;
-- alter table public.lab_gallery_entries validate constraint lab_gallery_morph_ranges;
-- alter table public.lab_gallery_entries validate constraint lab_gallery_planter_ranges;
-- alter table public.lab_gallery_entries validate constraint lab_gallery_site_ranges;
