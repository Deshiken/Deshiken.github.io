-- create user data
-- One JSON document per user per key (e.g. 'savedDraftList', 'uprisingMaps',
-- 'descentPartyBuilderOptions'), mirroring what the app keeps in localStorage.

create table public.user_data (
  owner_id   text        not null default auth.uid() references auth."user"(id) on delete cascade,
  key        text        not null check (char_length(key) between 1 and 100),
  value      jsonb       not null,
  updated_at timestamptz not null default now(),
  primary key (owner_id, key)
);

alter table public.user_data enable row level security;

create policy "user_data_select_own" on public.user_data
  for select to authenticated
  using ((select auth.uid()) = owner_id);

create policy "user_data_insert_own" on public.user_data
  for insert to authenticated
  with check ((select auth.uid()) = owner_id);

create policy "user_data_update_own" on public.user_data
  for update to authenticated
  using ((select auth.uid()) = owner_id)
  with check ((select auth.uid()) = owner_id);

create policy "user_data_delete_own" on public.user_data
  for delete to authenticated
  using ((select auth.uid()) = owner_id);

grant select, insert, update, delete on public.user_data to authenticated;
