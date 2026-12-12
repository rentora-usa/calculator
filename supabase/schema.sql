-- =========================================================
-- Arcade backend schema (Supabase / Postgres)
-- Run once in the Supabase SQL editor.
-- Public visitors: read-only. Staff (rows in public.staff): full write.
-- =========================================================

create extension if not exists pgcrypto;

-- ---------- Tables ----------
create table if not exists public.games (
  id          uuid primary key default gen_random_uuid(),
  slug        text unique not null check (slug ~ '^[a-z0-9-]+$'),
  title       text not null,
  description text default '',
  category    text default 'Arcade',
  tags        text[] default '{}',
  url         text default '',
  thumbnail   text default '',
  plays       integer not null default 0,
  published   boolean not null default true,
  new_tab     boolean not null default false,  -- open outside the player (sites that block embedding)
  created_at  timestamptz not null default now()
);

create table if not exists public.announcements (
  id         uuid primary key default gen_random_uuid(),
  message    text not null,
  link       text default '',
  level      text not null default 'info' check (level in ('info','warning')),
  active     boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.settings (
  key        text primary key,
  value      jsonb not null,
  updated_at timestamptz not null default now()
);

create table if not exists public.staff (
  user_id    uuid primary key references auth.users(id) on delete cascade,
  email      text,
  role       text not null default 'editor' check (role in ('editor','admin')),
  created_at timestamptz not null default now()
);

-- API access (RLS below decides which rows/actions are actually allowed)
grant usage on schema public to anon, authenticated;
grant select on public.games, public.announcements, public.settings to anon;
grant select, insert, update, delete on public.games, public.announcements, public.settings, public.staff to authenticated;

-- ---------- Helpers ----------
create or replace function public.is_staff()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.staff where user_id = auth.uid());
$$;

create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.staff where user_id = auth.uid() and role = 'admin');
$$;

-- Anyone may bump a play counter, nothing else.
create or replace function public.increment_plays(game_slug text)
returns void language sql security definer set search_path = public as $$
  update public.games set plays = plays + 1 where slug = game_slug and published;
$$;
grant execute on function public.increment_plays(text) to anon, authenticated;

-- Admins add staff by email (the person must already have a Supabase Auth account).
create or replace function public.add_staff(staff_email text, staff_role text default 'editor')
returns text language plpgsql security definer set search_path = public, auth as $$
declare uid uuid;
begin
  if not public.is_admin() then raise exception 'Only admins can add staff'; end if;
  select id into uid from auth.users where lower(email) = lower(staff_email);
  if uid is null then return 'no_user'; end if;
  insert into public.staff (user_id, email, role) values (uid, lower(staff_email), staff_role)
  on conflict (user_id) do update set role = excluded.role;
  return 'ok';
end $$;
grant execute on function public.add_staff(text, text) to authenticated;

-- ---------- Row Level Security ----------
alter table public.games         enable row level security;
alter table public.announcements enable row level security;
alter table public.settings      enable row level security;
alter table public.staff         enable row level security;

drop policy if exists "games read"  on public.games;
drop policy if exists "games write" on public.games;
create policy "games read"  on public.games for select using (published or public.is_staff());
create policy "games write" on public.games for all    using (public.is_staff()) with check (public.is_staff());

drop policy if exists "ann read"  on public.announcements;
drop policy if exists "ann write" on public.announcements;
create policy "ann read"  on public.announcements for select using (active or public.is_staff());
create policy "ann write" on public.announcements for all    using (public.is_staff()) with check (public.is_staff());

drop policy if exists "settings read"  on public.settings;
drop policy if exists "settings write" on public.settings;
create policy "settings read"  on public.settings for select using (true);
create policy "settings write" on public.settings for all    using (public.is_staff()) with check (public.is_staff());

drop policy if exists "staff read self"   on public.staff;
drop policy if exists "staff admin write" on public.staff;
create policy "staff read self"   on public.staff for select using (user_id = auth.uid() or public.is_admin());
create policy "staff admin write" on public.staff for all    using (public.is_admin()) with check (public.is_admin());

-- ---------- Realtime (site updates live when staff edit) ----------
do $$ begin
  alter publication supabase_realtime add table public.games, public.announcements, public.settings;
exception when others then null; end $$;

-- ---------- Seed ----------
insert into public.games (slug, title, category, description, url, plays, created_at) values
  ('serpent',   'Serpent',   'Arcade',   'Eat, grow, don''t bite yourself. A clean take on the classic snake formula.', 'games/serpent.html',   420, '2026-11-02'),
  ('brickfall', 'Brickfall', 'Arcade',   'Bounce the ball, break every brick, keep the paddle moving.',                'games/brickfall.html', 365, '2026-11-09'),
  ('drift',     'Drift',     'Action',   'Pilot a tiny ship through an endless field of drifting rocks.',              'games/drift.html',     512, '2026-11-20'),
  ('pairs',     'Pairs',     'Puzzle',   'Flip cards, remember symbols, clear the board in as few moves as you can.',  'games/pairs.html',     230, '2026-11-27'),
  ('krillion',  'Krillion',  'Featured', 'The big one. Drops Monday at 10 AM ET.',                                     '',                     0,   '2026-12-14')
on conflict (slug) do nothing;

insert into public.settings (key, value) values
  ('gotw', '{"slug":"drift"}'),
  ('drop', '{"title":"Krillion","at":"2026-12-14T15:00:00Z","url":"","game_slug":"krillion"}')
on conflict (key) do nothing;

insert into public.announcements (message, level)
select 'Krillion drops Monday at 10 AM ET. Favorite games now save on this device.', 'info'
where not exists (select 1 from public.announcements);

-- ---------- Storage: uploaded game files + thumbnails ----------
insert into storage.buckets (id, name, public, file_size_limit)
values ('games', 'games', true, 52428800)
on conflict (id) do update set public = true;

drop policy if exists "games files read"   on storage.objects;
drop policy if exists "games files insert" on storage.objects;
drop policy if exists "games files update" on storage.objects;
drop policy if exists "games files delete" on storage.objects;
create policy "games files read"   on storage.objects for select using (bucket_id = 'games');
create policy "games files insert" on storage.objects for insert to authenticated with check (bucket_id = 'games' and public.is_staff());
create policy "games files update" on storage.objects for update to authenticated using (bucket_id = 'games' and public.is_staff()) with check (bucket_id = 'games' and public.is_staff());
create policy "games files delete" on storage.objects for delete to authenticated using (bucket_id = 'games' and public.is_staff());

-- ---------- Make someone staff ----------
-- 1. Authentication → Users → Add user (email + password, auto-confirm).
-- 2. Then run:
--    insert into public.staff (user_id, email, role)
--    select id, email, 'admin' from auth.users where email = 'you@example.com';
