-- InkConvert schema for project reccrgwhbyihmqgaslnz only

create extension if not exists "pgcrypto";

create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text,
  created_at timestamptz not null default now()
);

create table if not exists public.hands (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null default 'My handwriting',
  status text not null default 'incomplete' check (status in ('incomplete', 'ready')),
  coverage jsonb not null default '{}'::jsonb,
  ligatures text[] not null default array['th','ing','er','ch','ck','sch','ei','ie','tt','ll','ss','st'],
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.calibration_uploads (
  id uuid primary key default gen_random_uuid(),
  hand_id uuid not null references public.hands (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  storage_path text not null,
  parse_status text not null default 'pending'
    check (parse_status in ('pending', 'processing', 'done', 'error')),
  error text,
  created_at timestamptz not null default now()
);

create table if not exists public.glyphs (
  id uuid primary key default gen_random_uuid(),
  hand_id uuid not null references public.hands (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  char_key text not null,
  variant_index int not null default 0,
  advance double precision not null default 0.5,
  strokes jsonb not null,
  created_at timestamptz not null default now(),
  unique (hand_id, char_key, variant_index)
);

create table if not exists public.paper_templates (
  paper_key text primary key,
  label text not null,
  storage_path text,
  meta jsonb not null default '{}'::jsonb
);

create table if not exists public.generations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  hand_id uuid references public.hands (id) on delete set null,
  settings jsonb not null default '{}'::jsonb,
  input_text text not null,
  input_hash text not null,
  output_path text,
  created_at timestamptz not null default now()
);

create index if not exists hands_user_id_idx on public.hands (user_id);
create index if not exists glyphs_hand_id_idx on public.glyphs (hand_id);
create index if not exists glyphs_user_id_idx on public.glyphs (user_id);
create index if not exists calibration_uploads_hand_id_idx on public.calibration_uploads (hand_id);
create index if not exists generations_user_id_idx on public.generations (user_id);

alter table public.profiles enable row level security;
alter table public.hands enable row level security;
alter table public.calibration_uploads enable row level security;
alter table public.glyphs enable row level security;
alter table public.paper_templates enable row level security;
alter table public.generations enable row level security;

drop policy if exists "profiles_select_own" on public.profiles;
drop policy if exists "profiles_insert_own" on public.profiles;
drop policy if exists "profiles_update_own" on public.profiles;
drop policy if exists "hands_select_own" on public.hands;
drop policy if exists "hands_insert_own" on public.hands;
drop policy if exists "hands_update_own" on public.hands;
drop policy if exists "hands_delete_own" on public.hands;
drop policy if exists "uploads_select_own" on public.calibration_uploads;
drop policy if exists "uploads_insert_own" on public.calibration_uploads;
drop policy if exists "uploads_update_own" on public.calibration_uploads;
drop policy if exists "uploads_delete_own" on public.calibration_uploads;
drop policy if exists "glyphs_select_own" on public.glyphs;
drop policy if exists "glyphs_insert_own" on public.glyphs;
drop policy if exists "glyphs_update_own" on public.glyphs;
drop policy if exists "glyphs_delete_own" on public.glyphs;
drop policy if exists "templates_select_all" on public.paper_templates;
drop policy if exists "generations_select_own" on public.generations;
drop policy if exists "generations_insert_own" on public.generations;
drop policy if exists "generations_delete_own" on public.generations;
drop policy if exists "calibrations_own_read" on storage.objects;
drop policy if exists "calibrations_own_insert" on storage.objects;
drop policy if exists "calibrations_own_update" on storage.objects;
drop policy if exists "calibrations_own_delete" on storage.objects;
drop policy if exists "outputs_own_read" on storage.objects;
drop policy if exists "outputs_own_insert" on storage.objects;
drop policy if exists "outputs_own_delete" on storage.objects;
drop policy if exists "templates_public_read" on storage.objects;


create policy "profiles_select_own" on public.profiles for select using (auth.uid() = id);
create policy "profiles_insert_own" on public.profiles for insert with check (auth.uid() = id);
create policy "profiles_update_own" on public.profiles for update using (auth.uid() = id);

create policy "hands_select_own" on public.hands for select using (auth.uid() = user_id);
create policy "hands_insert_own" on public.hands for insert with check (auth.uid() = user_id);
create policy "hands_update_own" on public.hands for update using (auth.uid() = user_id);
create policy "hands_delete_own" on public.hands for delete using (auth.uid() = user_id);

create policy "uploads_select_own" on public.calibration_uploads for select using (auth.uid() = user_id);
create policy "uploads_insert_own" on public.calibration_uploads for insert with check (auth.uid() = user_id);
create policy "uploads_update_own" on public.calibration_uploads for update using (auth.uid() = user_id);
create policy "uploads_delete_own" on public.calibration_uploads for delete using (auth.uid() = user_id);

create policy "glyphs_select_own" on public.glyphs for select using (auth.uid() = user_id);
create policy "glyphs_insert_own" on public.glyphs for insert with check (auth.uid() = user_id);
create policy "glyphs_update_own" on public.glyphs for update using (auth.uid() = user_id);
create policy "glyphs_delete_own" on public.glyphs for delete using (auth.uid() = user_id);

create policy "templates_select_all" on public.paper_templates for select using (true);

create policy "generations_select_own" on public.generations for select using (auth.uid() = user_id);
create policy "generations_insert_own" on public.generations for insert with check (auth.uid() = user_id);
create policy "generations_delete_own" on public.generations for delete using (auth.uid() = user_id);

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, display_name)
  values (new.id, split_part(new.email, '@', 1));
  insert into public.hands (user_id, name)
  values (new.id, 'My handwriting');
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

insert into public.paper_templates (paper_key, label, meta) values
  ('ruled-yellow', 'Ruled · yellow', '{"file":"a4-ruled-yellow.goodnotes"}'::jsonb),
  ('ruled-white', 'Ruled · white', '{"file":"a4-ruled-white.goodnotes"}'::jsonb),
  ('wide-yellow', 'Wide ruled · yellow', '{"file":"a4-wide-yellow.goodnotes"}'::jsonb),
  ('wide-white', 'Wide ruled · white', '{"file":"a4-wide-white.goodnotes"}'::jsonb),
  ('grid-yellow', 'Grid · yellow', '{"file":"a4-grid-yellow.goodnotes"}'::jsonb),
  ('grid-white', 'Grid · white', '{"file":"a4-grid-white.goodnotes"}'::jsonb)
on conflict (paper_key) do nothing;

insert into storage.buckets (id, name, public, file_size_limit)
values
  ('calibrations', 'calibrations', false, 52428800),
  ('outputs', 'outputs', false, 52428800),
  ('templates', 'templates', true, 20971520)
on conflict (id) do nothing;

create policy "calibrations_own_read"
  on storage.objects for select
  using (bucket_id = 'calibrations' and auth.uid()::text = (storage.foldername(name))[1]);
create policy "calibrations_own_insert"
  on storage.objects for insert
  with check (bucket_id = 'calibrations' and auth.uid()::text = (storage.foldername(name))[1]);
create policy "calibrations_own_update"
  on storage.objects for update
  using (bucket_id = 'calibrations' and auth.uid()::text = (storage.foldername(name))[1]);
create policy "calibrations_own_delete"
  on storage.objects for delete
  using (bucket_id = 'calibrations' and auth.uid()::text = (storage.foldername(name))[1]);

create policy "outputs_own_read"
  on storage.objects for select
  using (bucket_id = 'outputs' and auth.uid()::text = (storage.foldername(name))[1]);
create policy "outputs_own_insert"
  on storage.objects for insert
  with check (bucket_id = 'outputs' and auth.uid()::text = (storage.foldername(name))[1]);
create policy "outputs_own_delete"
  on storage.objects for delete
  using (bucket_id = 'outputs' and auth.uid()::text = (storage.foldername(name))[1]);

create policy "templates_public_read"
  on storage.objects for select
  using (bucket_id = 'templates');
