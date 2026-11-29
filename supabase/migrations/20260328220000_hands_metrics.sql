-- Per-hand spacing rhythm learned from sentence lines on the calibration sheet.
alter table public.hands
  add column if not exists metrics jsonb not null default '{}'::jsonb;
