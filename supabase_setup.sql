-- Thrive: Supabase database setup
-- Run in Supabase Dashboard -> SQL Editor. This table stores each user's app data in one JSONB payload.
create table if not exists public.user_data (
  user_id uuid primary key references auth.users(id) on delete cascade,
  payload jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

alter table public.user_data enable row level security;

-- Start from no broad access; allow authenticated users to operate only on their own row.
revoke all on table public.user_data from anon, authenticated;
grant select, insert, update, delete on table public.user_data to authenticated;

drop policy if exists "Users can read own Thrive data" on public.user_data;
create policy "Users can read own Thrive data"
  on public.user_data for select to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "Users can insert own Thrive data" on public.user_data;
create policy "Users can insert own Thrive data"
  on public.user_data for insert to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "Users can update own Thrive data" on public.user_data;
create policy "Users can update own Thrive data"
  on public.user_data for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "Users can delete own Thrive data" on public.user_data;
create policy "Users can delete own Thrive data"
  on public.user_data for delete to authenticated
  using ((select auth.uid()) = user_id);

-- Optional: enable live cross-device refresh for the app's own data table.
-- This is idempotent and can be run with the setup above.
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'user_data'
  ) then
    alter publication supabase_realtime add table public.user_data;
  end if;
end $$;

-- ============================================================================
-- Thrive v20/v21: one row per item (task, note, money entry, meal, workout,
-- health day, habit, recurring task rule, recurring money rule)
-- ============================================================================
-- The whole-document user_data row above remains as a backup. The app now also
-- writes each item separately so two devices can merge changes by item id
-- instead of replacing the whole document. A deleted row keeps a tombstone
-- (deleted = true) so a deletion on one device also removes the item elsewhere.
create table if not exists public.thrive_items (
  user_id uuid not null references auth.users(id) on delete cascade,
  kind text not null,
  item_id text not null,
  payload jsonb,
  updated_at timestamptz not null default now(),
  deleted boolean not null default false,
  primary key (user_id, kind, item_id)
);

create index if not exists thrive_items_user_updated_idx
  on public.thrive_items (user_id, updated_at desc);

alter table public.thrive_items enable row level security;
revoke all on table public.thrive_items from anon, authenticated;
grant select, insert, update, delete on public.thrive_items to authenticated;

drop policy if exists "Users can read own Thrive items" on public.thrive_items;
create policy "Users can read own Thrive items"
  on public.thrive_items for select to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "Users can insert own Thrive items" on public.thrive_items;
create policy "Users can insert own Thrive items"
  on public.thrive_items for insert to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "Users can update own Thrive items" on public.thrive_items;
create policy "Users can update own Thrive items"
  on public.thrive_items for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "Users can delete own Thrive items" on public.thrive_items;
create policy "Users can delete own Thrive items"
  on public.thrive_items for delete to authenticated
  using ((select auth.uid()) = user_id);

-- Live item updates on every signed-in device.
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'thrive_items'
  ) then
    alter publication supabase_realtime add table public.thrive_items;
  end if;
end $$;

-- ============================================================================
-- Journal attachments in Supabase Storage
-- ============================================================================
-- The bucket is public so a note can show an image from a simple URL. Only the
-- signed-in owner can upload, replace or delete files inside their own folder
-- (<user-id>/<note-id>/<file>). Run this once.
insert into storage.buckets (id, name, public)
values ('journal', 'journal', true)
on conflict (id) do update set public = true;

drop policy if exists "Thrive journal read own files" on storage.objects;
create policy "Thrive journal read own files"
  on storage.objects for select to authenticated
  using (bucket_id = 'journal' and (storage.foldername(name))[1] = (select auth.uid())::text);

drop policy if exists "Thrive journal upload own files" on storage.objects;
create policy "Thrive journal upload own files"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'journal' and (storage.foldername(name))[1] = (select auth.uid())::text);

drop policy if exists "Thrive journal update own files" on storage.objects;
create policy "Thrive journal update own files"
  on storage.objects for update to authenticated
  using (bucket_id = 'journal' and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id = 'journal' and (storage.foldername(name))[1] = (select auth.uid())::text);

drop policy if exists "Thrive journal delete own files" on storage.objects;
create policy "Thrive journal delete own files"
  on storage.objects for delete to authenticated
  using (bucket_id = 'journal' and (storage.foldername(name))[1] = (select auth.uid())::text);

-- ============================================================================
-- Thrive v21: account deletion
-- ============================================================================
-- Settings -> Backup, export and account deletes the signed-in user's
-- user_data row, thrive_items rows and journal files through the policies
-- above, then calls the delete-account Edge Function. Deploy it once:
--   supabase functions deploy delete-account
-- The function removes the auth user with the service role key; that key must
-- never be placed in index.html or the publishable app code.


