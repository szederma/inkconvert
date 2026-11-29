-- Each account has exactly one handwriting profile.
drop index if exists public.hands_user_id_idx;
create unique index if not exists hands_user_id_key on public.hands (user_id);

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, display_name)
  values (new.id, split_part(new.email, '@', 1));
  insert into public.hands (user_id, name, languages)
  values (new.id, 'My handwriting', array['en', 'hu'])
  on conflict (user_id) do nothing;
  return new;
end;
$$;
