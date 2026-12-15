-- ============================================================================
-- PokéBoss — Esquema SQL completo para Supabase (Auth + Co-op + Admin + Códigos + Rankings + Adviento)
-- Hecho por: Ancor Montalvo Pena
--
-- Pega todo este bloque en Supabase -> SQL Editor -> New Query -> Run.
-- Es idempotente: puedes volver a ejecutarlo sin perder datos existentes.
-- ============================================================================

-- 1. Tablas principales
create table if not exists public.users (
  id uuid primary key references auth.users(id) on delete cascade,
  name text not null default 'Entrenador',
  email text not null default '',
  save jsonb not null default '{}'::jsonb,
  banned boolean not null default false,
  ban_reason text not null default '',
  banned_at bigint not null default 0,
  banned_by text not null default '',
  created_at bigint not null default (extract(epoch from now()) * 1000)::bigint,
  updated_at bigint not null default (extract(epoch from now()) * 1000)::bigint
);

create table if not exists public.admins (
  uid uuid primary key references auth.users(id) on delete cascade,
  email text not null default '',
  created_at timestamptz not null default now()
);

create table if not exists public.bans (
  uid uuid primary key references auth.users(id) on delete cascade,
  active boolean not null default true,
  reason text not null default '',
  banned_at bigint not null default 0,
  banned_by text not null default ''
);

create table if not exists public.coop_rooms (
  code text primary key,
  host_uid uuid not null references auth.users(id) on delete cascade,
  host_name text not null default 'Anfitrión',
  mode text not null default 'endless',
  boss_dex integer not null default 144,
  boss_tier integer not null default 1,
  status text not null default 'lobby',
  round integer not null default 1,
  seed integer not null default 4242,
  players jsonb not null default '{}'::jsonb,
  boss_state jsonb,
  over jsonb,
  closed_by_admin boolean not null default false,
  created_at bigint not null default (extract(epoch from now()) * 1000)::bigint,
  updated_at bigint not null default (extract(epoch from now()) * 1000)::bigint
);

-- 1b. Códigos promocionales creados desde el Panel Admin
create table if not exists public.promo_codes (
  code text primary key,
  label text not null default 'Recompensa',
  coins integer not null default 0,
  t1 integer not null default 0,
  t10 integer not null default 0,
  dex integer,
  shiny boolean not null default false,
  max_uses integer not null default 100,
  used_count integer not null default 0,
  active boolean not null default true,
  created_by text not null default 'Admin',
  created_at bigint not null default (extract(epoch from now()) * 1000)::bigint,
  expires_at bigint
);

create table if not exists public.promo_redemptions (
  code text not null references public.promo_codes(code) on delete cascade,
  uid uuid not null references auth.users(id) on delete cascade,
  redeemed_at bigint not null default (extract(epoch from now()) * 1000)::bigint,
  primary key (code, uid)
);

-- 1c. Rankings de Tiempo (Guantelete Infinito) y Reclamo de Premios
create table if not exists public.boss_rankings (
  uid uuid primary key references auth.users(id) on delete cascade,
  name text not null default 'Entrenador',
  dex integer not null default 25,
  shiny boolean not null default false,
  stars integer not null default 1,
  best_solo_secs integer not null default 0,
  best_coop_secs integer not null default 0,
  best_round integer not null default 0,
  best_bosses integer not null default 0,
  fastest_eternatus_secs integer not null default 0,
  fastest_arceus_secs integer not null default 0,
  updated_at bigint not null default (extract(epoch from now()) * 1000)::bigint
);

create table if not exists public.ranking_reward_claims (
  uid uuid not null references auth.users(id) on delete cascade,
  reward_key text not null,
  claimed_at bigint not null default (extract(epoch from now()) * 1000)::bigint,
  primary key (uid, reward_key)
);

-- 1d. Calendario de Adviento y Regalos de Navidad
create table if not exists public.calendar_claims (
  uid uuid not null references auth.users(id) on delete cascade,
  claim_key text not null,
  claimed_at bigint not null default (extract(epoch from now()) * 1000)::bigint,
  primary key (uid, claim_key)
);

-- 2. Funciones auxiliares de seguridad
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.admins where uid = auth.uid());
$$;

create or replace function public.is_banned()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.bans where uid = auth.uid() and active = true)
      or exists (select 1 from public.users where id = auth.uid() and banned = true);
$$;

-- 3. Trigger para proteger campos de baneo
create or replace function public.protect_user_ban_fields()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then
    if tg_op = 'INSERT' then
      new.banned := false;
      new.ban_reason := '';
      new.banned_at := 0;
      new.banned_by := '';
    elsif tg_op = 'UPDATE' then
      new.banned := old.banned;
      new.ban_reason := old.ban_reason;
      new.banned_at := old.banned_at;
      new.banned_by := old.banned_by;
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_protect_user_ban on public.users;
create trigger trg_protect_user_ban
  before insert or update on public.users
  for each row execute function public.protect_user_ban_fields();

-- 3b. Trigger anti-trampas para proteger monedas, tickets y colección frente a ediciones directas
create or replace function public.protect_user_save_integrity()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_old jsonb := coalesce(old.save, '{}'::jsonb);
  v_new jsonb := coalesce(new.save, '{}'::jsonb);
  v_old_coins bigint := coalesce((v_old->>'coins')::bigint, 800);
  v_new_coins bigint := coalesce((v_new->>'coins')::bigint, 800);
  v_old_t1 bigint := coalesce((v_old->'tickets'->>'t1')::bigint, 5);
  v_new_t1 bigint := coalesce((v_new->'tickets'->>'t1')::bigint, 5);
  v_old_t10 bigint := coalesce((v_old->'tickets'->>'t10')::bigint, 0);
  v_new_t10 bigint := coalesce((v_new->'tickets'->>'t10')::bigint, 0);
  v_old_owned int := coalesce((select count(*) from jsonb_object_keys(coalesce(v_old->'owned', '{}'::jsonb))), 0);
  v_new_owned int := coalesce((select count(*) from jsonb_object_keys(coalesce(v_new->'owned', '{}'::jsonb))), 0);
  v_old_shiny int := coalesce((select count(*) from jsonb_object_keys(coalesce(v_old->'shiny', '{}'::jsonb))), 0);
  v_new_shiny int := coalesce((select count(*) from jsonb_object_keys(coalesce(v_new->'shiny', '{}'::jsonb))), 0);
begin
  if public.is_admin() then
    return new;
  end if;

  if v_new_coins < 0 or v_new_t1 < 0 or v_new_t10 < 0 then
    raise exception 'SAVE_TAMPER_NEGATIVE';
  end if;

  if tg_op = 'INSERT' then
    if v_new_coins > 25000 or v_new_t1 > 30 or v_new_t10 > 5 or v_new_owned > 50 or v_new_shiny > 10 then
      raise exception 'SAVE_TAMPER_INIT';
    end if;
  elsif tg_op = 'UPDATE' then
    if (v_new_coins - v_old_coins) > 30000
       or (v_new_t1 - v_old_t1) > 30
       or (v_new_t10 - v_old_t10) > 6
       or (v_new_owned - v_old_owned) > 25
       or (v_new_shiny - v_old_shiny) > 12 then
      raise exception 'SAVE_TAMPER_DETECTED';
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_protect_user_save on public.users;
create trigger trg_protect_user_save
  before insert or update on public.users
  for each row execute function public.protect_user_save_integrity();

-- 4. Permisos base de Postgres y Row Level Security (RLS)
grant usage on schema public to anon, authenticated;
grant select, insert, update on table public.users to authenticated;
grant select on table public.admins to authenticated;
grant select, insert, update, delete on table public.bans to authenticated;
grant select, insert, update, delete on table public.coop_rooms to authenticated;
grant select on table public.promo_codes to authenticated;
grant select on table public.promo_redemptions to authenticated;
grant select on table public.boss_rankings to anon, authenticated;
grant select on table public.ranking_reward_claims to authenticated;
grant select on table public.calendar_claims to authenticated;

alter table public.users enable row level security;
alter table public.admins enable row level security;
alter table public.bans enable row level security;
alter table public.coop_rooms enable row level security;
alter table public.promo_codes enable row level security;
alter table public.promo_redemptions enable row level security;
alter table public.boss_rankings enable row level security;
alter table public.ranking_reward_claims enable row level security;
alter table public.calendar_claims enable row level security;

-- Políticas de users / admins / bans / coop_rooms
drop policy if exists "users_select_own_or_admin" on public.users;
create policy "users_select_own_or_admin" on public.users
  for select using (auth.uid() = id or public.is_admin());

drop policy if exists "users_insert_own" on public.users;
create policy "users_insert_own" on public.users
  for insert with check (auth.uid() = id);

drop policy if exists "users_update_own_or_admin" on public.users;
create policy "users_update_own_or_admin" on public.users
  for update using (auth.uid() = id or public.is_admin())
  with check (auth.uid() = id or public.is_admin());

drop policy if exists "admins_select_own" on public.admins;
create policy "admins_select_own" on public.admins
  for select using (auth.uid() = uid);

drop policy if exists "bans_select_own_or_admin" on public.bans;
create policy "bans_select_own_or_admin" on public.bans
  for select using (auth.uid() = uid or public.is_admin());

drop policy if exists "bans_admin_write" on public.bans;
create policy "bans_admin_write" on public.bans
  for all using (public.is_admin())
  with check (public.is_admin());

drop policy if exists "coop_rooms_select" on public.coop_rooms;
create policy "coop_rooms_select" on public.coop_rooms
  for select using ((auth.uid() is not null and not public.is_banned()) or public.is_admin());

drop policy if exists "coop_rooms_insert" on public.coop_rooms;
create policy "coop_rooms_insert" on public.coop_rooms
  for insert with check (auth.uid() = host_uid and not public.is_banned());

drop policy if exists "coop_rooms_update" on public.coop_rooms;
create policy "coop_rooms_update" on public.coop_rooms
  for update using ((auth.uid() = host_uid and not public.is_banned()) or public.is_admin())
  with check ((auth.uid() = host_uid and not public.is_banned()) or public.is_admin());

drop policy if exists "coop_rooms_delete" on public.coop_rooms;
create policy "coop_rooms_delete" on public.coop_rooms
  for delete using ((auth.uid() = host_uid and not public.is_banned()) or public.is_admin());

-- Políticas de promo_codes / redemptions
drop policy if exists "promo_codes_admin_read" on public.promo_codes;
create policy "promo_codes_admin_read" on public.promo_codes
  for select using (public.is_admin());

drop policy if exists "promo_codes_admin_write" on public.promo_codes;
create policy "promo_codes_admin_write" on public.promo_codes
  for all using (public.is_admin())
  with check (public.is_admin());

drop policy if exists "promo_redemptions_own" on public.promo_redemptions;
create policy "promo_redemptions_own" on public.promo_redemptions
  for select using (auth.uid() = uid or public.is_admin());

-- Políticas de boss_rankings / claims / calendar
drop policy if exists "boss_rankings_public_read" on public.boss_rankings;
create policy "boss_rankings_public_read" on public.boss_rankings
  for select using (true);

drop policy if exists "boss_rankings_admin_delete" on public.boss_rankings;
create policy "boss_rankings_admin_delete" on public.boss_rankings
  for delete using (public.is_admin());

drop policy if exists "ranking_claims_own" on public.ranking_reward_claims;
create policy "ranking_claims_own" on public.ranking_reward_claims
  for select using (auth.uid() = uid or public.is_admin());

drop policy if exists "calendar_claims_own" on public.calendar_claims;
create policy "calendar_claims_own" on public.calendar_claims
  for select using (auth.uid() = uid or public.is_admin());

-- 5. Funciones RPC atómicas para Cooperativo y Administración
create or replace function public.coop_join_room(p_code text, p_player jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_code text := upper(trim(coalesce(p_code, '')));
  v_room public.coop_rooms%rowtype;
  v_count int;
  v_safe_player jsonb;
begin
  if v_uid is null then raise exception 'AUTH_REQUIRED'; end if;
  if public.is_banned() then raise exception 'USER_BANNED'; end if;

  select * into v_room from public.coop_rooms where code = v_code for update;
  if not found then raise exception 'ROOM_NOT_FOUND'; end if;
  if v_room.status = 'ended' then raise exception 'ROOM_ENDED'; end if;
  if v_room.status <> 'lobby' and not (v_room.players ? v_uid::text) then
    raise exception 'ROOM_STARTED';
  end if;

  select count(*) into v_count from jsonb_object_keys(coalesce(v_room.players, '{}'::jsonb));
  if v_count >= 4 and not (v_room.players ? v_uid::text) then
    raise exception 'ROOM_FULL';
  end if;

  v_safe_player := coalesce(p_player, '{}'::jsonb) || jsonb_build_object('uid', v_uid::text);

  update public.coop_rooms
  set players = coalesce(players, '{}'::jsonb) || jsonb_build_object(v_uid::text, v_safe_player),
      updated_at = (extract(epoch from now()) * 1000)::bigint
  where code = v_code
  returning * into v_room;

  return to_jsonb(v_room);
end;
$$;

create or replace function public.coop_upsert_player(p_code text, p_patch jsonb)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_code text := upper(trim(coalesce(p_code, '')));
  v_cur jsonb;
begin
  if v_uid is null then raise exception 'AUTH_REQUIRED'; end if;
  if public.is_banned() then raise exception 'USER_BANNED'; end if;

  select players -> (v_uid::text) into v_cur from public.coop_rooms where code = v_code for update;
  if not found then return; end if;

  update public.coop_rooms
  set players = jsonb_set(
        coalesce(players, '{}'::jsonb),
        array[v_uid::text],
        coalesce(v_cur, jsonb_build_object('uid', v_uid::text)) || (coalesce(p_patch, '{}'::jsonb) - 'uid'),
        true
      ),
      updated_at = (extract(epoch from now()) * 1000)::bigint
  where code = v_code and status <> 'ended';
end;
$$;

create or replace function public.coop_leave_room(p_code text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_code text := upper(trim(coalesce(p_code, '')));
  v_room public.coop_rooms%rowtype;
begin
  if v_uid is null then return; end if;
  select * into v_room from public.coop_rooms where code = v_code for update;
  if not found then return; end if;

  if v_room.host_uid = v_uid then
    update public.coop_rooms
    set status = 'ended',
        updated_at = (extract(epoch from now()) * 1000)::bigint
    where code = v_code;
  else
    update public.coop_rooms
    set players = coalesce(players, '{}'::jsonb) - (v_uid::text),
        updated_at = (extract(epoch from now()) * 1000)::bigint
    where code = v_code;
  end if;
end;
$$;

create or replace function public.admin_set_ban(
  p_target_uid uuid,
  p_banned boolean,
  p_reason text default '',
  p_admin_name text default 'Admin'
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_now bigint := (extract(epoch from now()) * 1000)::bigint;
  v_reason text := case when p_banned then coalesce(nullif(trim(p_reason), ''), 'Incumplimiento de normas de PokéBoss.') else '' end;
begin
  if not public.is_admin() then raise exception 'NOT_ADMIN'; end if;

  update public.users
  set banned = p_banned,
      ban_reason = v_reason,
      banned_at = case when p_banned then v_now else 0 end,
      banned_by = case when p_banned then coalesce(p_admin_name, 'Admin') else '' end
  where id = p_target_uid;

  if p_banned then
    insert into public.bans (uid, active, reason, banned_at, banned_by)
    values (p_target_uid, true, v_reason, v_now, coalesce(p_admin_name, 'Admin'))
    on conflict (uid) do update
      set active = true, reason = excluded.reason, banned_at = excluded.banned_at, banned_by = excluded.banned_by;
  else
    delete from public.bans where uid = p_target_uid;
  end if;
end;
$$;

create or replace function public.admin_close_room(p_code text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_code text := upper(trim(coalesce(p_code, '')));
  v_now bigint := (extract(epoch from now()) * 1000)::bigint;
begin
  if not public.is_admin() then raise exception 'NOT_ADMIN'; end if;

  update public.coop_rooms
  set status = 'ended',
      closed_by_admin = true,
      updated_at = v_now
  where code = v_code;

  delete from public.coop_rooms
  where status = 'ended' and updated_at < (v_now - 60000);
end;
$$;

-- 6. RPCs de Códigos Promocionales (Admin + Jugador)
create or replace function public.admin_create_promo_code(
  p_code text,
  p_label text default 'Recompensa',
  p_coins integer default 0,
  p_t1 integer default 0,
  p_t10 integer default 0,
  p_dex integer default null,
  p_shiny boolean default false,
  p_max_uses integer default 100,
  p_days_valid integer default 0
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_code text := upper(regexp_replace(trim(coalesce(p_code, '')), '[^A-Z0-9_-]', '', 'g'));
  v_now bigint := (extract(epoch from now()) * 1000)::bigint;
  v_exp bigint := case when coalesce(p_days_valid, 0) > 0 then v_now + (p_days_valid::bigint * 86400000) else null end;
  v_row public.promo_codes%rowtype;
begin
  if not public.is_admin() then raise exception 'NOT_ADMIN'; end if;
  if length(v_code) < 3 or length(v_code) > 24 then raise exception 'INVALID_CODE_FORMAT'; end if;

  insert into public.promo_codes (
    code, label, coins, t1, t10, dex, shiny, max_uses, used_count, active, created_by, created_at, expires_at
  ) values (
    v_code,
    coalesce(nullif(trim(p_label), ''), 'Recompensa'),
    greatest(0, coalesce(p_coins, 0)),
    greatest(0, coalesce(p_t1, 0)),
    greatest(0, coalesce(p_t10, 0)),
    case when p_dex is not null and p_dex > 0 then p_dex else null end,
    coalesce(p_shiny, false),
    greatest(1, coalesce(p_max_uses, 1)),
    0,
    true,
    coalesce((select name from public.users where id = auth.uid()), 'Admin'),
    v_now,
    v_exp
  )
  on conflict (code) do update set
    label = excluded.label,
    coins = excluded.coins,
    t1 = excluded.t1,
    t10 = excluded.t10,
    dex = excluded.dex,
    shiny = excluded.shiny,
    max_uses = excluded.max_uses,
    active = true,
    expires_at = excluded.expires_at
  returning * into v_row;

  return to_jsonb(v_row);
end;
$$;

create or replace function public.admin_toggle_promo_code(p_code text, p_active boolean)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then raise exception 'NOT_ADMIN'; end if;
  update public.promo_codes set active = p_active where code = upper(trim(p_code));
end;
$$;

create or replace function public.admin_delete_promo_code(p_code text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then raise exception 'NOT_ADMIN'; end if;
  delete from public.promo_codes where code = upper(trim(p_code));
end;
$$;

create or replace function public.redeem_promo_code(p_code text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_code text := upper(trim(coalesce(p_code, '')));
  v_now bigint := (extract(epoch from now()) * 1000)::bigint;
  v_row public.promo_codes%rowtype;
begin
  if v_uid is null then raise exception 'AUTH_REQUIRED'; end if;
  if public.is_banned() then raise exception 'USER_BANNED'; end if;
  if v_code = '' then raise exception 'CODE_NOT_FOUND'; end if;

  select * into v_row from public.promo_codes where code = v_code for update;
  if not found then raise exception 'CODE_NOT_FOUND'; end if;
  if not v_row.active then raise exception 'CODE_INACTIVE'; end if;
  if v_row.expires_at is not null and v_now > v_row.expires_at then raise exception 'CODE_EXPIRED'; end if;
  if v_row.used_count >= v_row.max_uses then raise exception 'CODE_EXHAUSTED'; end if;
  if exists (select 1 from public.promo_redemptions where code = v_code and uid = v_uid) then
    raise exception 'CODE_ALREADY_REDEEMED';
  end if;

  insert into public.promo_redemptions (code, uid, redeemed_at) values (v_code, v_uid, v_now);
  update public.promo_codes set used_count = used_count + 1 where code = v_code;

  return jsonb_build_object(
    'code', v_row.code,
    'label', v_row.label,
    'coins', v_row.coins,
    't1', v_row.t1,
    't10', v_row.t10,
    'dex', v_row.dex,
    'shiny', v_row.shiny
  );
end;
$$;

-- 7. RPCs de Rankings de Tiempo y Recompensas
create or replace function public.submit_boss_run(
  p_name text,
  p_dex integer,
  p_shiny boolean,
  p_stars integer,
  p_is_coop boolean,
  p_secs integer,
  p_round integer,
  p_bosses integer,
  p_eternatus_secs integer default 0,
  p_arceus_secs integer default 0
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_now bigint := (extract(epoch from now()) * 1000)::bigint;
  v_secs int := greatest(0, least(86400, coalesce(p_secs, 0)));
  v_round int := greatest(1, least(500, coalesce(p_round, 1)));
  v_bosses int := greatest(0, least(500, coalesce(p_bosses, 0)));
  v_et int := greatest(0, least(86400, coalesce(p_eternatus_secs, 0)));
  v_ar int := greatest(0, least(86400, coalesce(p_arceus_secs, 0)));
  v_row public.boss_rankings%rowtype;
begin
  if v_uid is null then raise exception 'AUTH_REQUIRED'; end if;
  if public.is_banned() then raise exception 'USER_BANNED'; end if;

  insert into public.boss_rankings (
    uid, name, dex, shiny, stars,
    best_solo_secs, best_coop_secs, best_round, best_bosses,
    fastest_eternatus_secs, fastest_arceus_secs, updated_at
  ) values (
    v_uid,
    left(coalesce(nullif(trim(p_name), ''), 'Entrenador'), 20),
    greatest(1, coalesce(p_dex, 25)),
    coalesce(p_shiny, false),
    greatest(1, least(10, coalesce(p_stars, 1))),
    case when p_is_coop then 0 else v_secs end,
    case when p_is_coop then v_secs else 0 end,
    v_round,
    v_bosses,
    v_et,
    v_ar,
    v_now
  )
  on conflict (uid) do update set
    name = excluded.name,
    dex = excluded.dex,
    shiny = excluded.shiny,
    stars = excluded.stars,
    best_solo_secs = greatest(public.boss_rankings.best_solo_secs, excluded.best_solo_secs),
    best_coop_secs = greatest(public.boss_rankings.best_coop_secs, excluded.best_coop_secs),
    best_round = greatest(public.boss_rankings.best_round, excluded.best_round),
    best_bosses = greatest(public.boss_rankings.best_bosses, excluded.best_bosses),
    fastest_eternatus_secs = case
      when excluded.fastest_eternatus_secs > 0 and (public.boss_rankings.fastest_eternatus_secs = 0 or excluded.fastest_eternatus_secs < public.boss_rankings.fastest_eternatus_secs)
      then excluded.fastest_eternatus_secs else public.boss_rankings.fastest_eternatus_secs end,
    fastest_arceus_secs = case
      when excluded.fastest_arceus_secs > 0 and (public.boss_rankings.fastest_arceus_secs = 0 or excluded.fastest_arceus_secs < public.boss_rankings.fastest_arceus_secs)
      then excluded.fastest_arceus_secs else public.boss_rankings.fastest_arceus_secs end,
    updated_at = v_now
  returning * into v_row;

  return to_jsonb(v_row);
end;
$$;

create or replace function public.claim_ranking_reward(p_reward_key text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_key text := trim(coalesce(p_reward_key, ''));
  v_now bigint := (extract(epoch from now()) * 1000)::bigint;
  v_rec public.boss_rankings%rowtype;
  v_best int := 0;
  v_rank int := 9999;
  v_season text := to_char(now() at time zone 'UTC', 'IYYY-IW');
  v_db_key text := v_key;
  v_coins int := 0;
  v_t1 int := 0;
  v_t10 int := 0;
  v_dex int := null;
  v_shiny boolean := false;
begin
  if v_uid is null then raise exception 'AUTH_REQUIRED'; end if;
  if public.is_banned() then raise exception 'USER_BANNED'; end if;

  select * into v_rec from public.boss_rankings where uid = v_uid;
  if not found then raise exception 'NO_RANKING_RECORD'; end if;
  v_best := greatest(v_rec.best_solo_secs, v_rec.best_coop_secs);

  if v_key = 'time_180' then
    if v_best < 180 then raise exception 'REQUIREMENT_NOT_MET'; end if;
    v_coins := 800; v_t1 := 3;
  elsif v_key = 'time_420' then
    if v_best < 420 then raise exception 'REQUIREMENT_NOT_MET'; end if;
    v_coins := 1800; v_t10 := 1;
  elsif v_key = 'time_720' then
    if v_best < 720 then raise exception 'REQUIREMENT_NOT_MET'; end if;
    v_coins := 3500; v_t10 := 2; v_dex := 384;
  elsif v_key in ('top1', 'top3', 'top10') then
    v_db_key := v_key || '_' || v_season;
    select pos into v_rank from (
      select uid, row_number() over (order by greatest(best_solo_secs, best_coop_secs) desc, best_round desc) as pos
      from public.boss_rankings
      where greatest(best_solo_secs, best_coop_secs) > 0
    ) ranked where uid = v_uid;

    if v_key = 'top1' then
      if coalesce(v_rank, 9999) > 1 then raise exception 'REQUIREMENT_NOT_MET'; end if;
      v_coins := 5000; v_t10 := 3; v_dex := 493; v_shiny := true;
    elsif v_key = 'top3' then
      if coalesce(v_rank, 9999) > 3 then raise exception 'REQUIREMENT_NOT_MET'; end if;
      v_coins := 2800; v_t10 := 2;
    elsif v_key = 'top10' then
      if coalesce(v_rank, 9999) > 10 then raise exception 'REQUIREMENT_NOT_MET'; end if;
      v_coins := 1400; v_t1 := 5;
    end if;
  else
    raise exception 'INVALID_REWARD_KEY';
  end if;

  if exists (select 1 from public.ranking_reward_claims where uid = v_uid and reward_key = v_db_key) then
    raise exception 'ALREADY_CLAIMED';
  end if;

  insert into public.ranking_reward_claims (uid, reward_key, claimed_at) values (v_uid, v_db_key, v_now);

  return jsonb_build_object(
    'reward_key', v_db_key,
    'coins', v_coins,
    't1', v_t1,
    't10', v_t10,
    'dex', v_dex,
    'shiny', v_shiny
  );
end;
$$;

create or replace function public.admin_delete_ranking(p_target_uid uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then raise exception 'NOT_ADMIN'; end if;
  delete from public.boss_rankings where uid = p_target_uid;
end;
$$;

-- 8. RPC de Calendario de Adviento y Navidad (validado con fecha del servidor)
create or replace function public.claim_calendar_gift(p_claim_key text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_key text := trim(coalesce(p_claim_key, ''));
  v_now bigint := (extract(epoch from now()) * 1000)::bigint;
  v_d date := (now() at time zone 'Europe/Madrid')::date;
  v_m int := extract(month from v_d)::int;
  v_day int := extract(day from v_d)::int;
  v_adv_day int;
begin
  if v_uid is null then raise exception 'AUTH_REQUIRED'; end if;
  if public.is_banned() then raise exception 'USER_BANNED'; end if;

  if v_key ~ '^adv_([1-9]|1[0-9]|2[0-4])$' then
    v_adv_day := substring(v_key from 5)::int;
    if not (v_m = 12 and v_day >= v_adv_day) and not (v_m = 1 and v_day <= 6) then
      raise exception 'CALENDAR_LOCKED';
    end if;
  elsif v_key = 'xmas_25' then
    if not ((v_m = 12 and v_day >= 25) or (v_m = 1 and v_day <= 6)) then raise exception 'CALENDAR_LOCKED'; end if;
  elsif v_key = 'xmas_26' then
    if not ((v_m = 12 and v_day >= 26) or (v_m = 1 and v_day <= 6)) then raise exception 'CALENDAR_LOCKED'; end if;
  elsif v_key = 'xmas_31' then
    if not ((v_m = 12 and v_day >= 31) or (v_m = 1 and v_day <= 6)) then raise exception 'CALENDAR_LOCKED'; end if;
  elsif v_key = 'reyes_6' then
    if not (v_m = 1 and v_day >= 6) then raise exception 'CALENDAR_LOCKED'; end if;
  else
    raise exception 'INVALID_CALENDAR_KEY';
  end if;

  if exists (select 1 from public.calendar_claims where uid = v_uid and claim_key = v_key) then
    raise exception 'ALREADY_CLAIMED';
  end if;

  insert into public.calendar_claims (uid, claim_key, claimed_at) values (v_uid, v_key, v_now);
  return jsonb_build_object('claim_key', v_key, 'claimed_at', v_now);
end;
$$;

grant execute on function public.coop_join_room(text, jsonb) to authenticated;
grant execute on function public.coop_upsert_player(text, jsonb) to authenticated;
grant execute on function public.coop_leave_room(text) to authenticated;
grant execute on function public.admin_set_ban(uuid, boolean, text, text) to authenticated;
grant execute on function public.admin_close_room(text) to authenticated;
grant execute on function public.admin_create_promo_code(text, text, integer, integer, integer, integer, boolean, integer, integer) to authenticated;
grant execute on function public.admin_toggle_promo_code(text, boolean) to authenticated;
grant execute on function public.admin_delete_promo_code(text) to authenticated;
grant execute on function public.redeem_promo_code(text) to authenticated;
grant execute on function public.submit_boss_run(text, integer, boolean, integer, boolean, integer, integer, integer, integer, integer) to authenticated;
grant execute on function public.claim_ranking_reward(text) to authenticated;
grant execute on function public.admin_delete_ranking(uuid) to authenticated;
grant execute on function public.claim_calendar_gift(text) to authenticated;

-- 9. Activar Supabase Realtime
do $$
begin
  alter publication supabase_realtime add table public.users;
exception when duplicate_object then null;
end $$;

do $$
begin
  alter publication supabase_realtime add table public.bans;
exception when duplicate_object then null;
end $$;

do $$
begin
  alter publication supabase_realtime add table public.coop_rooms;
exception when duplicate_object then null;
end $$;

-- 10. Asignar tu cuenta como Administrador:
-- insert into public.admins (uid, email)
-- select id, email from auth.users where email = 'ancor.primee@gmail.com'
-- on conflict (uid) do nothing;
