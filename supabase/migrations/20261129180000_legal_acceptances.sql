-- Record of which Terms / Privacy Policy versions each user accepted, and when.
create table if not exists public.legal_acceptances (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  document text not null check (document in ('terms', 'privacy')),
  version text not null check (char_length(version) between 1 and 40),
  source text not null default 'signup' check (source in ('signup', 'update')),
  accepted_at timestamptz not null default now(),
  unique (user_id, document, version)
);

create index if not exists legal_acceptances_user_id_idx on public.legal_acceptances (user_id);

alter table public.legal_acceptances enable row level security;

drop policy if exists "legal_acceptances_select_own" on public.legal_acceptances;
create policy "legal_acceptances_select_own"
  on public.legal_acceptances for select
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "legal_acceptances_insert_own" on public.legal_acceptances;
create policy "legal_acceptances_insert_own"
  on public.legal_acceptances for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

-- Acceptances are an audit record: no updates or deletes from clients (rows go when the account is deleted).

-- New accounts: create the profile and hand, and store the versions accepted on the signup form.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  terms_version text := nullif(new.raw_user_meta_data ->> 'terms_version', '');
  privacy_version text := nullif(new.raw_user_meta_data ->> 'privacy_version', '');
begin
  insert into public.profiles (id, display_name)
  values (new.id, split_part(new.email, '@', 1));
  insert into public.hands (user_id, name, languages)
  values (new.id, 'My handwriting', array['en'])
  on conflict (user_id) do nothing;

  if terms_version is not null and char_length(terms_version) <= 40 then
    insert into public.legal_acceptances (user_id, document, version, source)
    values (new.id, 'terms', terms_version, 'signup')
    on conflict do nothing;
  end if;
  if privacy_version is not null and char_length(privacy_version) <= 40 then
    insert into public.legal_acceptances (user_id, document, version, source)
    values (new.id, 'privacy', privacy_version, 'signup')
    on conflict do nothing;
  end if;

  return new;
end;
$$;
