-- MiPizzaLab en Supabase. Todo lleva el prefijo pizza_ / pizza-: comparte proyecto con otra app y no debe tocar nada suyo.
-- Tabla con RLS y sin políticas: nadie entra directamente. Solo por las funciones de abajo, que exigen la clave secreta.
create table public.pizza_backups (
  id bigint generated always as identity primary key,
  key_hash text not null,
  data jsonb not null,
  device text,
  size_bytes integer not null default 0,
  created_at timestamptz not null default now()
);
create index pizza_backups_key_created_idx on public.pizza_backups (key_hash, created_at desc);
alter table public.pizza_backups enable row level security;
revoke all on public.pizza_backups from anon, authenticated;

create function public._pizza_hash(p_key text) returns text
language plpgsql immutable set search_path = '' as $$
begin
  if p_key is null or p_key !~ '^[A-Za-z0-9_-]{32,128}$' then raise exception 'clave invalida'; end if;
  return encode(sha256(convert_to(p_key, 'utf8')), 'hex');
end $$;

-- Guarda una copia. Conserva las 40 más recientes y, además, la última de cada día de los 90 últimos días.
create function public.pizza_save_backup(p_key text, p_data jsonb, p_device text default null)
returns timestamptz language plpgsql security definer set search_path = '' as $$
declare h text := public._pizza_hash(p_key); ts timestamptz; n integer;
begin
  if p_data is null or jsonb_typeof(p_data) <> 'object' or jsonb_typeof(p_data->'datos') is distinct from 'object' then
    raise exception 'datos invalidos';
  end if;
  n := octet_length(p_data::text);
  if n > 5000000 then raise exception 'copia demasiado grande'; end if;
  insert into public.pizza_backups (key_hash, data, device, size_bytes)
    values (h, p_data, left(p_device, 200), n) returning created_at into ts;
  delete from public.pizza_backups b where b.key_hash = h
    and b.id not in (select x.id from public.pizza_backups x where x.key_hash = h order by x.created_at desc, x.id desc limit 40)
    and b.id not in (
      select distinct on ((x.created_at at time zone 'Europe/Madrid')::date) x.id from public.pizza_backups x
      where x.key_hash = h and x.created_at > now() - interval '90 days'
      order by (x.created_at at time zone 'Europe/Madrid')::date, x.created_at desc, x.id desc);
  return ts;
end $$;

create function public.pizza_list_backups(p_key text)
returns table (id bigint, created_at timestamptz, size_bytes integer, device text)
language plpgsql security definer set search_path = '' as $$
declare h text := public._pizza_hash(p_key);
begin
  return query select b.id, b.created_at, b.size_bytes, b.device from public.pizza_backups b
    where b.key_hash = h order by b.created_at desc, b.id desc;
end $$;

create function public.pizza_get_backup(p_key text, p_id bigint)
returns table (id bigint, created_at timestamptz, data jsonb)
language plpgsql security definer set search_path = '' as $$
declare h text := public._pizza_hash(p_key);
begin
  return query select b.id, b.created_at, b.data from public.pizza_backups b where b.key_hash = h and b.id = p_id;
end $$;

revoke all on function public._pizza_hash(text) from public, anon, authenticated;
revoke all on function public.pizza_save_backup(text, jsonb, text) from public;
revoke all on function public.pizza_list_backups(text) from public;
revoke all on function public.pizza_get_backup(text, bigint) from public;
grant execute on function public.pizza_save_backup(text, jsonb, text) to anon, authenticated;
grant execute on function public.pizza_list_backups(text) to anon, authenticated;
grant execute on function public.pizza_get_backup(text, bigint) to anon, authenticated;

-- Fotos: carpeta privada sin políticas. Solo entra la Edge Function "pizza-photos" (docs/edge/pizza-photos.ts).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('pizza-photos', 'pizza-photos', false, 3000000, array['image/jpeg']);

create function public.pizza_photos_bytes() returns bigint
language sql security definer set search_path = '' as $$
  select coalesce(sum((metadata->>'size')::bigint), 0)::bigint from storage.objects where bucket_id = 'pizza-photos';
$$;
revoke all on function public.pizza_photos_bytes() from public, anon, authenticated;
grant execute on function public.pizza_photos_bytes() to service_role;

-- Cuentas (migración cuentas_apps): qué clave secreta corresponde a cada usuario en cada app (la misma cuenta vale para varias).
-- Solo entra la Edge Function "cuenta" (docs/edge/cuenta.ts) con la clave de servicio.
create table public.cuentas_apps (
  user_id uuid not null references auth.users (id) on delete cascade,
  app text not null check (app in ('pizza', 'gym')),
  clave text not null,
  anteriores text[] not null default '{}', -- claves sustituidas, por si hay que rescatar sus copias (migración cuentas_apps_anteriores)
  creada timestamptz not null default now(),
  primary key (user_id, app)
);
create index cuentas_apps_clave_idx on public.cuentas_apps (app, clave);
alter table public.cuentas_apps enable row level security;
revoke all on public.cuentas_apps from anon, authenticated;
grant select, insert, update on public.cuentas_apps to service_role;
