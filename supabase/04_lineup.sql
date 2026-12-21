-- Mevcut veritabanı için güncelleme: diziliş özelliği.
-- Supabase SQL Editor'de TEK SEFERDE çalıştırın.

-- Diziliş: rezervasyon sahibinin oyuncuları iki takıma bölüp sahaya dizdiği plan.
-- Yalnızca rezervasyonun sahibi okuyup yazabilir. İçerik uygulamada (zod) doğrulanır;
-- veritabanı sahipliği, tipi ve boyutu kontrol eder.
create table public.booking_lineups (
  booking_id uuid primary key references public.bookings(id) on delete cascade,
  data       jsonb not null check (jsonb_typeof(data) = 'object' and octet_length(data::text) <= 8000),
  updated_at timestamptz not null default now()
);
alter table public.booking_lineups enable row level security;
revoke all on public.booking_lineups from anon, authenticated;

create or replace function public.get_lineup(p_booking_id uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select l.data
  from public.booking_lineups l
  join public.bookings b on b.id = l.booking_id
  where l.booking_id = p_booking_id and b.user_id = auth.uid()
$$;

create or replace function public.save_lineup(p_booking_id uuid, p_data jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then raise exception 'not_authenticated'; end if;
  perform 1 from public.bookings b
   where b.id = p_booking_id and b.user_id = v_uid and b.status = 'active'
   for update;
  if not found then raise exception 'booking_not_found'; end if;
  if p_data is null or jsonb_typeof(p_data) <> 'object' or octet_length(p_data::text) > 8000 then
    raise exception 'invalid_lineup';
  end if;
  insert into public.booking_lineups (booking_id, data) values (p_booking_id, p_data)
  on conflict (booking_id) do update set data = excluded.data, updated_at = now();
end;
$$;

revoke execute on function public.get_lineup(uuid), public.save_lineup(uuid, jsonb) from public, anon;
grant execute on function public.get_lineup(uuid), public.save_lineup(uuid, jsonb) to authenticated;
