alter table public.hands
  add column if not exists languages text[] not null default array['en'::text];

update public.hands
set languages = array['en'::text, 'hu'::text]
where languages is null or cardinality(languages) = 0;
