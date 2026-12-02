-- Invite-only registration: codes managed by the site admin via service role APIs.

create table if not exists public.invite_codes (
  id uuid primary key default gen_random_uuid(),
  code text not null,
  label text,
  max_uses int not null default 1 check (max_uses > 0),
  uses_count int not null default 0 check (uses_count >= 0),
  expires_at timestamptz,
  revoked_at timestamptz,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  last_used_at timestamptz,
  constraint invite_codes_code_nonempty check (char_length(trim(code)) >= 6),
  constraint invite_codes_uses_within_max check (uses_count <= max_uses)
);

create unique index if not exists invite_codes_code_unique
  on public.invite_codes (upper(code));

create index if not exists invite_codes_created_at_idx
  on public.invite_codes (created_at desc);

create table if not exists public.invite_redemptions (
  id uuid primary key default gen_random_uuid(),
  invite_id uuid not null references public.invite_codes (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  email text not null,
  redeemed_at timestamptz not null default now(),
  constraint invite_redemptions_user_unique unique (user_id)
);

create index if not exists invite_redemptions_invite_id_idx
  on public.invite_redemptions (invite_id);

alter table public.invite_codes enable row level security;
alter table public.invite_redemptions enable row level security;

-- No direct client access — all reads/writes go through privileged server routes.
revoke all on table public.invite_codes from anon, authenticated;
revoke all on table public.invite_redemptions from anon, authenticated;

grant select, insert, update, delete on table public.invite_codes to service_role;
grant select, insert, update, delete on table public.invite_redemptions to service_role;

create or replace function public.redeem_invite_code(
  p_code text,
  p_user_id uuid,
  p_email text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row public.invite_codes%rowtype;
  v_norm text := upper(trim(both from coalesce(p_code, '')));
begin
  if p_user_id is null or coalesce(trim(both from p_email), '') = '' then
    return jsonb_build_object('ok', false, 'error', 'invalid_args');
  end if;

  if v_norm = '' or char_length(v_norm) < 6 then
    return jsonb_build_object('ok', false, 'error', 'invalid');
  end if;

  if exists (select 1 from public.invite_redemptions where user_id = p_user_id) then
    return jsonb_build_object('ok', true, 'already', true);
  end if;

  select * into v_row
  from public.invite_codes
  where upper(code) = v_norm
  for update;

  if not found then
    return jsonb_build_object('ok', false, 'error', 'invalid');
  end if;

  if v_row.revoked_at is not null then
    return jsonb_build_object('ok', false, 'error', 'revoked');
  end if;

  if v_row.expires_at is not null and v_row.expires_at <= now() then
    return jsonb_build_object('ok', false, 'error', 'expired');
  end if;

  if v_row.uses_count >= v_row.max_uses then
    return jsonb_build_object('ok', false, 'error', 'exhausted');
  end if;

  update public.invite_codes
  set
    uses_count = uses_count + 1,
    last_used_at = now()
  where id = v_row.id;

  insert into public.invite_redemptions (invite_id, user_id, email)
  values (v_row.id, p_user_id, lower(trim(both from p_email)));

  return jsonb_build_object('ok', true, 'invite_id', v_row.id);
end;
$$;

revoke all on function public.redeem_invite_code(text, uuid, text) from public;
revoke all on function public.redeem_invite_code(text, uuid, text) from anon, authenticated;
grant execute on function public.redeem_invite_code(text, uuid, text) to service_role;

create or replace function public.peek_invite_code(p_code text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row public.invite_codes%rowtype;
  v_norm text := upper(trim(both from coalesce(p_code, '')));
begin
  if v_norm = '' or char_length(v_norm) < 6 then
    return jsonb_build_object('ok', false, 'error', 'invalid');
  end if;

  select * into v_row
  from public.invite_codes
  where upper(code) = v_norm;

  if not found then
    return jsonb_build_object('ok', false, 'error', 'invalid');
  end if;

  if v_row.revoked_at is not null then
    return jsonb_build_object('ok', false, 'error', 'revoked');
  end if;

  if v_row.expires_at is not null and v_row.expires_at <= now() then
    return jsonb_build_object('ok', false, 'error', 'expired');
  end if;

  if v_row.uses_count >= v_row.max_uses then
    return jsonb_build_object('ok', false, 'error', 'exhausted');
  end if;

  return jsonb_build_object(
    'ok', true,
    'id', v_row.id,
    'remaining', v_row.max_uses - v_row.uses_count
  );
end;
$$;

revoke all on function public.peek_invite_code(text) from public;
revoke all on function public.peek_invite_code(text) from anon, authenticated;
grant execute on function public.peek_invite_code(text) to service_role;
