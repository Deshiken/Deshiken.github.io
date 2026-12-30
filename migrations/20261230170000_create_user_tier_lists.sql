-- create user tier lists
-- Named game tier lists. A user can have several; the id is made in the browser.

create table public.user_tier_lists (
  id         uuid        primary key,
  owner_id   text        not null default auth.uid() references auth."user"(id) on delete cascade,
  name       text        not null check (char_length(btrim(name)) between 1 and 100),
  board      jsonb       not null,  -- games per tier, see tier-list-data.ts
  updated_at timestamptz not null default now()
);

create index user_tier_lists_owner_updated on public.user_tier_lists (owner_id, updated_at desc);

alter table public.user_tier_lists enable row level security;

create policy "user_tier_lists_select_own" on public.user_tier_lists
  for select to authenticated
  using ((select auth.uid()) = owner_id);

create policy "user_tier_lists_insert_own" on public.user_tier_lists
  for insert to authenticated
  with check ((select auth.uid()) = owner_id);

create policy "user_tier_lists_update_own" on public.user_tier_lists
  for update to authenticated
  using ((select auth.uid()) = owner_id)
  with check ((select auth.uid()) = owner_id);

create policy "user_tier_lists_delete_own" on public.user_tier_lists
  for delete to authenticated
  using ((select auth.uid()) = owner_id);

grant select, insert, update, delete on public.user_tier_lists to authenticated;

-- Carry over the single unnamed list that the first version kept in user_data.
insert into public.user_tier_lists (id, owner_id, name, board, updated_at)
select gen_random_uuid(), owner_id, 'My Tier List', value, updated_at
from public.user_data
where key = 'gameTierList';
