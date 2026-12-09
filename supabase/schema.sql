-- Daily Breaker database (Supabase free tier).
-- Paste this whole file into Supabase → SQL Editor → New query → Run. Running it again is safe.

-- ---------- members ----------
create table if not exists public.profiles (
  id uuid primary key references auth.users on delete cascade,
  name text,
  email text,
  role text not null default 'member' check (role in ('owner', 'member')),
  plan text not null default 'Pro' check (plan in ('Free', 'Pro', 'Elite')),
  status text not null default 'Trial' check (status in ('Trial', 'Active', 'Suspended')),
  trial_ends_at timestamptz not null default now() + interval '1 day',
  country text,
  created_at timestamptz not null default now()
);

create or replace function public.is_owner() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from profiles where id = auth.uid() and role = 'owner');
$$;

-- Pro access: owner, paying member, or a trial that has not ended
create or replace function public.has_access() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from profiles
    where id = auth.uid()
      and (role = 'owner'
        or (status = 'Active' and plan in ('Pro', 'Elite'))
        or (status = 'Trial' and trial_ends_at > now()))
  );
$$;

-- New sign-up -> profile with a 1-day trial. The very first person to sign up becomes the owner.
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into profiles (id, name, email, country, role)
  values (
    new.id,
    coalesce(new.raw_user_meta_data ->> 'name', split_part(new.email, '@', 1)),
    new.email,
    new.raw_user_meta_data ->> 'country',
    case when exists (select 1 from profiles where role = 'owner') then 'member' else 'owner' end
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

alter table profiles enable row level security;
drop policy if exists "read own profile or owner reads all" on profiles;
create policy "read own profile or owner reads all" on profiles for select using (id = auth.uid() or is_owner());
drop policy if exists "owner updates members" on profiles;
create policy "owner updates members" on profiles for update using (is_owner());
drop policy if exists "owner removes members" on profiles;
create policy "owner removes members" on profiles for delete using (is_owner());

-- Member count per country, for the globe on the home page (no names or emails)
create or replace function public.member_countries() returns table (country text, members bigint)
language sql stable security definer set search_path = public as $$
  select coalesce(country, 'Other'), count(*) from profiles where status <> 'Suspended' group by 1 order by 2 desc;
$$;
grant execute on function public.member_countries() to anon, authenticated;

-- ---------- signals ----------
create table if not exists public.signals (
  id bigserial primary key,
  key text unique,                      -- stops the scanner posting the same trade twice
  symbol text not null,
  mode text not null,
  side smallint not null,               -- -1 short, 1 long
  kind text,                            -- FVG / OB / manual
  entry double precision not null,
  stop double precision not null,
  tp1 double precision not null,
  tp2 double precision not null,
  split boolean not null default true,
  score smallint,
  score_text text,
  status text not null default 'open',  -- open, tp1, stop, breakeven, tp2, timeout, cancelled
  result_r double precision,
  opened_at timestamptz not null default now(),
  hit1_at timestamptz,
  closed_at timestamptz,
  source text not null default 'auto',  -- auto / manual
  approved boolean not null default true,
  note text,
  created_at timestamptz not null default now()
);
create index if not exists signals_opened on signals (opened_at desc);

alter table signals enable row level security;
-- Members with access see signals live. Everyone else sees them 24 hours late (the honest public track record).
drop policy if exists "signals readable" on signals;
create policy "signals readable" on signals for select using (
  is_owner() or (approved and (has_access() or opened_at < now() - interval '24 hours'))
);
drop policy if exists "owner writes signals" on signals;
create policy "owner writes signals" on signals for all using (is_owner()) with check (is_owner());

-- Setups that are forming (GET READY, waiting for the retest)
create table if not exists public.setups (
  key text primary key,
  symbol text not null,
  mode text not null,
  side smallint not null,
  level double precision not null,
  stop double precision not null,
  tp1 double precision not null,
  tp2 double precision not null,
  score smallint,
  score_text text,
  seen_at timestamptz not null,
  until_at timestamptz not null,
  outcome text not null default 'waiting',
  updated_at timestamptz not null default now()
);
alter table setups enable row level security;
drop policy if exists "setups for members with access" on setups;
create policy "setups for members with access" on setups for select using (has_access());

-- ---------- community ----------
create table if not exists public.channels (
  id text primary key,
  name text not null,
  description text,
  read_only boolean not null default false,
  sort int not null default 100
);
insert into channels (id, name, description, read_only, sort) values
  ('announcements', 'announcements', 'News from the team', true, 1),
  ('signals', 'signals', 'Every signal, posted automatically', true, 2),
  ('general', 'general', 'Chat about anything trading', false, 3),
  ('btc-eth', 'btc-eth', 'Majors', false, 4),
  ('learning', 'learning', 'Questions, no question too basic', false, 5),
  ('trade-reviews', 'trade-reviews', 'Share your trades and lessons', false, 6)
on conflict (id) do nothing;

alter table channels enable row level security;
drop policy if exists "channels readable" on channels;
create policy "channels readable" on channels for select using (auth.uid() is not null);
drop policy if exists "owner manages channels" on channels;
create policy "owner manages channels" on channels for all using (is_owner()) with check (is_owner());

create table if not exists public.messages (
  id bigserial primary key,
  channel text not null references channels on delete cascade,
  user_id uuid references auth.users on delete set null,
  author text not null,
  role text not null default 'Member',
  body text not null check (char_length(body) between 1 and 2000),
  signal_id bigint references signals on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists messages_channel on messages (channel, created_at desc);

create table if not exists public.settings (
  key text primary key,
  value jsonb not null
);
insert into settings (key, value) values
  ('auto_mode', '"approve"'),
  ('slow_mode', 'false'),
  ('muted', '[]'),
  ('strategies', '{"D-1h": true, "4h-1h": true, "D-15m": true}')
on conflict (key) do nothing;
alter table settings enable row level security;
drop policy if exists "settings readable" on settings;
create policy "settings readable" on settings for select using (auth.uid() is not null);
drop policy if exists "owner changes settings" on settings;
create policy "owner changes settings" on settings for all using (is_owner()) with check (is_owner());

create or replace function public.is_muted() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select value ? auth.uid()::text from settings where key = 'muted'), false);
$$;

alter table messages enable row level security;
drop policy if exists "members read chat" on messages;
create policy "members read chat" on messages for select using (auth.uid() is not null);
drop policy if exists "members post" on messages;
create policy "members post" on messages for insert with check (
  user_id = auth.uid()
  and not is_muted()
  and (is_owner() or not exists (select 1 from channels c where c.id = channel and c.read_only))
  and exists (select 1 from profiles p where p.id = auth.uid() and p.status <> 'Suspended')
);
drop policy if exists "owner deletes messages" on messages;
create policy "owner deletes messages" on messages for delete using (is_owner() or user_id = auth.uid());

-- ---------- alerts and notifications ----------
create table if not exists public.alerts (
  id bigserial primary key,
  user_id uuid not null references auth.users on delete cascade default auth.uid(),
  symbol text not null,
  type text not null check (type in ('above', 'below', 'signal', 'setup')),
  value double precision,
  channels text not null default 'In-app',
  last_price double precision,
  triggered_at timestamptz,
  created_at timestamptz not null default now()
);
alter table alerts enable row level security;
drop policy if exists "own alerts" on alerts;
create policy "own alerts" on alerts for all using (user_id = auth.uid()) with check (user_id = auth.uid());

create table if not exists public.notifications (
  id bigserial primary key,
  user_id uuid references auth.users on delete cascade,  -- null = everyone
  audience text not null default 'All members',
  title text not null,
  body text,
  created_at timestamptz not null default now()
);
alter table notifications enable row level security;
drop policy if exists "read my notifications" on notifications;
create policy "read my notifications" on notifications for select using (user_id = auth.uid() or (user_id is null and auth.uid() is not null) or is_owner());
drop policy if exists "owner sends notifications" on notifications;
create policy "owner sends notifications" on notifications for insert with check (is_owner());

-- ---------- Pine-style scripts and indicator / mode switches ----------
-- The owner's own indicators, written in the Pine Editor on the chart page.
create table if not exists public.scripts (
  id bigserial primary key,
  name text not null,
  source text not null,
  members boolean not null default false,   -- members can add it to their chart
  owner_on boolean not null default true,   -- shows in the owner's own indicator list
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table scripts enable row level security;
drop policy if exists "scripts readable" on scripts;
create policy "scripts readable" on scripts for select using (is_owner() or members);
drop policy if exists "owner writes scripts" on scripts;
create policy "owner writes scripts" on scripts for all using (is_owner()) with check (is_owner());

-- Which indicators and Daily Break modes show for the owner and for members (read by every visitor).
insert into settings (key, value) values ('indicator_access', '{}'), ('mode_access', '{}') on conflict (key) do nothing;
drop policy if exists "settings readable" on settings;
create policy "settings readable" on settings for select using (auth.uid() is not null or key in ('indicator_access', 'mode_access'));

-- ---------- live updates ----------
do $$
begin
  begin alter publication supabase_realtime add table messages; exception when others then null; end;
  begin alter publication supabase_realtime add table notifications; exception when others then null; end;
  begin alter publication supabase_realtime add table signals; exception when others then null; end;
end $$;

-- ---------------------------------------------------------------------------
-- Data API access. Newer Supabase projects don't always grant this
-- automatically for tables made in the SQL editor ("permission denied for table").
-- Row Level Security above still decides which rows each user can see or change.
-- ---------------------------------------------------------------------------
grant usage on schema public to anon, authenticated, service_role;
grant select, insert, update, delete on all tables in schema public to anon, authenticated;
grant all on all tables in schema public to service_role;
grant usage, select on all sequences in schema public to anon, authenticated, service_role;
grant execute on all functions in schema public to anon, authenticated, service_role;
alter default privileges in schema public grant select, insert, update, delete on tables to anon, authenticated;
alter default privileges in schema public grant all on tables to service_role;
alter default privileges in schema public grant usage, select on sequences to anon, authenticated, service_role;
alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;
