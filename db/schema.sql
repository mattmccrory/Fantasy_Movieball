-- ============================================================
-- Fantasy Movieball — Database Schema
-- Target: Supabase (Postgres)
-- ============================================================

-- Enable UUID generation
create extension if not exists "pgcrypto";

-- ============================================================
-- USERS
-- ============================================================
create table users (
  id            uuid primary key default gen_random_uuid(),
  email         text unique not null,
  display_name  text not null,
  is_admin      boolean not null default false,
  created_at    timestamptz not null default now()
);

-- ============================================================
-- LEAGUES
-- ============================================================
create table leagues (
  id                uuid primary key default gen_random_uuid(),
  name              text not null,
  commissioner_id   uuid not null references users(id),
  created_at        timestamptz not null default now()
);

-- ============================================================
-- SEASONS
-- ============================================================
create table seasons (
  id               uuid primary key default gen_random_uuid(),
  league_id        uuid not null references leagues(id) on delete cascade,
  name             text not null,
  start_date       date not null,
  end_date         date not null,
  max_players      int not null default 8,
  max_roster_size  int,            -- null = no cap
  include_oscars   boolean not null default true,
  status           text not null default 'upcoming'
                   check (status in ('upcoming','active','completed')),
  created_at       timestamptz not null default now()
);

-- ============================================================
-- TEAMS
-- ============================================================
create table teams (
  id          uuid primary key default gen_random_uuid(),
  season_id   uuid not null references seasons(id) on delete cascade,
  user_id     uuid not null references users(id),
  team_name   text not null,
  created_at  timestamptz not null default now(),
  unique (season_id, user_id)
);

-- ============================================================
-- DRAFTS  (multiple per season)
-- ============================================================
create table drafts (
  id             uuid primary key default gen_random_uuid(),
  season_id      uuid not null references seasons(id) on delete cascade,
  draft_number   int not null,
  window_start   date not null,
  window_end     date not null,
  rounds         int not null default 6,
  order_type     text not null default 'random'
                 check (order_type in ('random','reverse_standings','manual')),
  pick_seconds   int not null default 60,
  scheduled_at   timestamptz,
  status         text not null default 'upcoming'
                 check (status in ('upcoming','active','completed','cancelled')),
  created_at     timestamptz not null default now(),
  -- Windows within a season must not overlap (enforced via app/trigger)
  unique (season_id, draft_number)
);

-- ============================================================
-- DRAFT_ORDER
-- ============================================================
create table draft_order (
  id        uuid primary key default gen_random_uuid(),
  draft_id  uuid not null references drafts(id) on delete cascade,
  team_id   uuid not null references teams(id),
  position  int not null,
  unique (draft_id, team_id),
  unique (draft_id, position)
);

-- ============================================================
-- DRAFT_PICKS
-- ============================================================
create table draft_picks (
  id            uuid primary key default gen_random_uuid(),
  draft_id      uuid not null references drafts(id) on delete cascade,
  team_id       uuid not null references teams(id),
  movie_id      uuid not null references movies(id),
  round_number  int not null,
  pick_number   int not null,
  picked_at     timestamptz not null default now(),
  unique (draft_id, movie_id)   -- a movie can only be picked once per draft
);

-- ============================================================
-- TAGS
-- ============================================================
create table tags (
  id    uuid primary key default gen_random_uuid(),
  name  text unique not null   -- e.g. 'franchise', 'animated', 'horror', 'A24'
);

-- ============================================================
-- MOVIES
-- ============================================================
create table movies (
  id            uuid primary key default gen_random_uuid(),
  title         text not null,
  release_date  date,
  description   text,
  trailer_url   text,
  status        text not null default 'upcoming'
                check (status in ('upcoming','released','cancelled','delayed')),
  created_at    timestamptz not null default now()
);

-- ============================================================
-- MOVIE_TAGS  (join table)
-- ============================================================
create table movie_tags (
  movie_id  uuid not null references movies(id) on delete cascade,
  tag_id    uuid not null references tags(id) on delete cascade,
  primary key (movie_id, tag_id)
);

-- ============================================================
-- MOVIE_STATS  (admin-entered snapshots — never overwrite)
-- ============================================================
create table movie_stats (
  id              uuid primary key default gen_random_uuid(),
  movie_id        uuid not null references movies(id) on delete cascade,
  as_of_date      date not null,
  box_office_m    numeric(10,3),   -- domestic gross in $M
  rt_rating       numeric(5,2),    -- averaged critic + audience, 0-100
  entered_by      uuid not null references users(id),
  created_at      timestamptz not null default now()
);

-- ============================================================
-- OSCAR_CATEGORIES
-- ============================================================
create table oscar_categories (
  id      uuid primary key default gen_random_uuid(),
  code    text unique not null,  -- e.g. 'BP', 'BD', 'LAD'
  name    text not null,         -- e.g. 'Best Picture'
  points  int not null
);

-- Seed default Oscar points from the planning doc [1]
insert into oscar_categories (code, name, points) values
  ('BP',  'Best Picture',              50),
  ('BD',  'Best Director',             30),
  ('LAD', 'Lead Actor/Actress',        30),
  ('SC',  'Best Score',                30),
  ('SP',  'Best Screenplay',           30),
  ('SAD', 'Supporting Actor/Actress',  10),
  ('ANI', 'Best Animated Film',        10),
  ('CIN', 'Best Cinematography',       10),
  ('EDT', 'Best Editing',              10),
  ('SND', 'Best Sound',                10),
  ('VFX', 'Best Visual Effects',       10);

-- ============================================================
-- MOVIE_OSCAR_WINS
-- ============================================================
create table movie_oscar_wins (
  id              uuid primary key default gen_random_uuid(),
  movie_id        uuid not null references movies(id) on delete cascade,
  category_id     uuid not null references oscar_categories(id),
  ceremony_year   int not null,
  unique (movie_id, category_id, ceremony_year)
);

-- ============================================================
-- ROSTER_SLOTS
-- ============================================================
create table roster_slots (
  id             uuid primary key default gen_random_uuid(),
  team_id        uuid not null references teams(id) on delete cascade,
  movie_id       uuid not null references movies(id),
  draft_pick_id  uuid references draft_picks(id),  -- null if added via waiver
  source         text not null check (source in ('draft','waiver')),
  added_at       timestamptz not null default now(),
  dropped_at     timestamptz                        -- null = still on roster
);

-- ============================================================
-- WAIVER_REQUESTS
-- ============================================================
create table waiver_requests (
  id             uuid primary key default gen_random_uuid(),
  season_id      uuid not null references seasons(id) on delete cascade,
  team_id        uuid not null references teams(id),
  drop_movie_id  uuid references movies(id),  -- null = straight add (if roster not full)
  add_movie_id   uuid not null references movies(id),
  status         text not null default 'pending'
                 check (status in ('pending','approved','denied','cancelled')),
  submitted_at   timestamptz not null default now(),
  resolved_at    timestamptz
);

-- ============================================================
-- MOVIES_SEEN  (social "seen it" feature)
-- ============================================================
create table movies_seen (
  user_id   uuid not null references users(id) on delete cascade,
  movie_id  uuid not null references movies(id) on delete cascade,
  seen_at   timestamptz not null default now(),
  primary key (user_id, movie_id)
);

-- ============================================================
-- AUDIT_LOG
-- ============================================================
create table audit_log (
  id          uuid primary key default gen_random_uuid(),
  admin_id    uuid not null references users(id),
  table_name  text not null,
  record_id   uuid not null,
  field_name  text not null,
  old_value   text,
  new_value   text,
  changed_at  timestamptz not null default now()
);

-- ============================================================
-- SCORING VIEW
-- Joins each movie's latest stat snapshot, applies the formula,
-- and adds Oscar points (when the season includes them).
-- points = 30 × log2(BO × 8.2^(BO/500)) × (1 + (R-40)/250 +
--          ((R-40)/200) × (600-BO)/700) + oscar_points
-- ============================================================
create or replace view movie_scores as
with latest_stats as (
  -- Most recent stat row per movie
  select distinct on (movie_id)
    movie_id,
    box_office_m  as bo,
    rt_rating     as r
  from movie_stats
  order by movie_id, as_of_date desc, created_at desc
),
oscar_totals as (
  select
    mow.movie_id,
    sum(oc.points) as oscar_points
  from movie_oscar_wins mow
  join oscar_categories oc on oc.id = mow.category_id
  group by mow.movie_id
)
select
  m.id                                                       as movie_id,
  m.title,
  ls.bo,
  ls.r,
  coalesce(ot.oscar_points, 0)                              as oscar_points,
  case
    when ls.bo is null or ls.bo <= 0 then null
    else
      30.0
      * log(2, ls.bo * pow(8.2, ls.bo / 500.0))
      * (
          1
          + (ls.r - 40) / 250.0
          + ((ls.r - 40) / 200.0) * (600.0 - ls.bo) / 700.0
        )
      + coalesce(ot.oscar_points, 0)
  end                                                        as total_points
from movies m
left join latest_stats ls  on ls.movie_id = m.id
left join oscar_totals ot  on ot.movie_id = m.id;

-- ============================================================
-- DRAFT WINDOW OVERLAP VALIDATION FUNCTION
-- Call before inserting/updating a draft to prevent overlapping
-- windows within the same season.
-- ============================================================
create or replace function check_draft_window_overlap()
returns trigger language plpgsql as $$
begin
  if exists (
    select 1 from drafts
    where season_id = new.season_id
      and id <> new.id
      and status <> 'cancelled'
      and (new.window_start, new.window_end) overlaps (window_start, window_end)
  ) then
    raise exception 'Draft windows must not overlap within a season.';
  end if;
  return new;
end;
$$;

create trigger trg_draft_window_overlap
before insert or update on drafts
for each row execute function check_draft_window_overlap();