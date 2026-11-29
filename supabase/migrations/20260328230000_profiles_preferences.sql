-- Create preferences (paper, pen, color, spacing) persisted on the user profile.
alter table public.profiles
  add column if not exists preferences jsonb not null default '{}'::jsonb;

comment on column public.profiles.preferences is
  'InkConvert Create preferences: paperId, penTool, penSizeMm, headingSizeMm, colorId, customColor, spacingFeel, seed, handId';
