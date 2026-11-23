-- Prepared for a later authenticated Supabase adapter.
-- The current local prototype DOES NOT connect to these tables.
-- Run once in a new Supabase project after reviewing the schema.

create table public.profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  learning_weight smallint not null default 50 check (learning_weight between 0 and 100),
  interests text[] not null default array['Engineering', 'AI & tech', 'Sports'],
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.notices (
  id text primary key default gen_random_uuid()::text,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  title text not null check (length(title) between 1 and 200),
  summary text not null,
  category text not null check (category in ('learning', 'life')),
  kind text not null check (kind in ('event', 'opportunity', 'deadline', 'announcement')),
  interests text[] not null default '{}',
  event_date date,
  event_time time,
  deadline_date date,
  deadline_time time,
  timezone text not null default 'America/New_York',
  location text,
  source_kind text not null check (source_kind in ('announcement', 'email', 'groupme')),
  source_name text not null,
  source_url text check (source_url is null or source_url ~ '^https?://'),
  original_text text not null,
  extraction_mode text not null check (extraction_mode in ('local', 'ai', 'example')),
  dismissed boolean not null default false,
  imported_at timestamptz not null default now(),
  constraint event_time_needs_date check (event_time is null or event_date is not null),
  constraint deadline_time_needs_date check (deadline_time is null or deadline_date is not null),
  unique (id, user_id)
);

create table public.saved_notices (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  notice_id text not null,
  saved_at timestamptz not null default now(),
  primary key (user_id, notice_id),
  foreign key (notice_id, user_id) references public.notices(id, user_id) on delete cascade
);

create index notices_owner_idx on public.notices(user_id);
create index notices_deadline_idx on public.notices(user_id, deadline_date);

alter table public.profiles enable row level security;
alter table public.notices enable row level security;
alter table public.saved_notices enable row level security;

create policy profiles_owner on public.profiles for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy notices_owner on public.notices for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy saved_notices_owner on public.saved_notices for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

revoke all on public.profiles, public.notices, public.saved_notices from anon;
grant select, insert, update, delete on public.profiles, public.notices, public.saved_notices to authenticated;

create function public.touch_profile_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at = now();
  return new;
end;
$$;
create trigger profile_updated before update on public.profiles
  for each row execute function public.touch_profile_updated_at();
