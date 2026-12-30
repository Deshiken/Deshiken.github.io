-- create user games
-- Board games a user imported from their BoardGameGeek collection.
-- One row per user per BGG game; re-importing updates rows instead of duplicating.

create table public.user_games (
  owner_id      text        not null default auth.uid() references auth."user"(id) on delete cascade,
  bgg_id        integer     not null check (bgg_id > 0),
  name          text        not null,
  year_published integer,
  min_players   integer,
  max_players   integer,
  playing_time  integer,       -- minutes, as BGG reports it
  thumbnail     text,
  categories    text[]      not null default '{}',
  mechanics     text[]      not null default '{}',
  bgg_username  text,          -- which BGG collection it came from
  updated_at    timestamptz not null default now(),
  primary key (owner_id, bgg_id)
);

alter table public.user_games enable row level security;

create policy "user_games_select_own" on public.user_games
  for select to authenticated
  using ((select auth.uid()) = owner_id);

create policy "user_games_insert_own" on public.user_games
  for insert to authenticated
  with check ((select auth.uid()) = owner_id);

create policy "user_games_update_own" on public.user_games
  for update to authenticated
  using ((select auth.uid()) = owner_id)
  with check ((select auth.uid()) = owner_id);

create policy "user_games_delete_own" on public.user_games
  for delete to authenticated
  using ((select auth.uid()) = owner_id);

grant select, insert, update, delete on public.user_games to authenticated;
