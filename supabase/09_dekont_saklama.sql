-- =====================================================================
-- Dekontların saklama süresi (2027-01-02). 08'den sonra, Supabase SQL Editor'de TEK SEFERDE çalıştırın.
-- Tekrar çalıştırılabilir. Kodu birleştirmeden ÖNCE çalıştırın; eski kod da bununla çalışmaya devam eder.
--
--   * Dekont dosyası, maçın ve yüklemenin üzerinden 30 gün geçince silinir. Silmeyi bu dosya değil,
--     her gece çalışan /api/cron/dekont-temizlik yapar (dosyalar yalnızca Storage API'siyle silinebilir).
--   * Kayıt kalır (purged_at dolar): "dekontu yüklenmişti" bilgisi ve eksik dekont listesi bozulmaz.
--   * Hiçbir rezervasyona bağlı olmayan dosyalar (yarım kalan yükleme, silinen üye) 1 gün sonra temizlenir.
-- =====================================================================

begin;

alter table public.booking_receipts add column if not exists purged_at timestamptz;

-- Saklama süresi: tek yerden değişir.
create or replace function public.receipt_keep()
returns interval language sql immutable set search_path = public as $$ select interval '30 days' $$;

-- Silinecek dosyaların yolları (yalnızca sunucu çağırır).
create or replace function public.receipts_to_purge(p_limit int default 200)
returns setof text language sql stable security definer set search_path = public as $$
  (select r.path
     from public.booking_receipts r
     join public.bookings b on b.id = r.booking_id
     join public.sessions se on se.id = b.session_id
    where r.purged_at is null
      and greatest(se.starts_at, r.uploaded_at) + public.receipt_keep() < now())
  union
  (select o.name
     from storage.objects o
    where o.bucket_id = 'receipts' and o.created_at < now() - interval '1 day'
      and not exists (select 1 from public.booking_receipts r where r.path = o.name and r.purged_at is null))
  limit greatest(1, least(coalesce(p_limit, 200), 1000))
$$;

-- Dosyası silinenleri işaretler. Süresi dolmamış bir dekont yanlışlıkla işaretlenemez.
create or replace function public.mark_receipts_purged(p_paths text[])
returns int language plpgsql security definer set search_path = public as $$
declare v_n int;
begin
  update public.booking_receipts r
     set purged_at = now()
    from public.bookings b join public.sessions se on se.id = b.session_id
   where b.id = r.booking_id and r.path = any(p_paths) and r.purged_at is null
     and greatest(se.starts_at, r.uploaded_at) + public.receipt_keep() < now();
  get diagnostics v_n = row_count;
  return v_n;
end;
$$;

-- Süresi dolmuş dekontun yerine yenisi yüklenirse kayıt yeniden geçerli olur.
create or replace function public.receipt_replaced()
returns trigger language plpgsql set search_path = public as $$
begin
  new.purged_at := null;
  return new;
end;
$$;
drop trigger if exists receipt_replaced on public.booking_receipts;
create trigger receipt_replaced before update of path on public.booking_receipts
  for each row when (new.path is distinct from old.path) execute function public.receipt_replaced();

-- Dosyası silinmiş dekontta receipt_mime boş, receipt_at doludur.
create or replace function public.get_my_bookings()
returns table (
  booking_id    uuid,
  starts_at     timestamptz,
  local_date    date,
  local_time    time,
  status        text,
  cancel_reason text,
  player_count  int,
  approved      boolean,
  receipt_mime  text,
  receipt_at    timestamptz
)
language sql stable security definer set search_path = public as $$
  select b.id, se.starts_at, se.local_date, se.local_time, b.status::text, b.cancel_reason,
         (select count(*)::int from public.booking_players bp where bp.booking_id = b.id),
         b.approved_at is not null,
         case when r.purged_at is null then r.mime end, r.uploaded_at
  from public.bookings b
  join public.sessions se on se.id = b.session_id
  left join public.booking_receipts r on r.booking_id = b.id
  where b.user_id = auth.uid()
  order by se.starts_at desc
  limit 100
$$;

create or replace function public.admin_member_bookings(p_user_id uuid)
returns table (
  booking_id    uuid,
  starts_at     timestamptz,
  local_date    date,
  local_time    time,
  status        text,
  cancel_reason text,
  player_count  int,
  approved      boolean,
  receipt_mime  text,
  receipt_at    timestamptz
)
language plpgsql stable security definer set search_path = public as $$
#variable_conflict use_column
begin
  perform public.assert_admin();
  return query
  select b.id, se.starts_at, se.local_date, se.local_time, b.status::text, b.cancel_reason,
         (select count(*)::int from public.booking_players bp where bp.booking_id = b.id),
         b.approved_at is not null, case when r.purged_at is null then r.mime end, r.uploaded_at
  from public.bookings b
  join public.sessions se on se.id = b.session_id
  left join public.booking_receipts r on r.booking_id = b.id
  where b.user_id = p_user_id
  order by se.starts_at desc
  limit 30;
end;
$$;

-- Dekont bilgisi (sahibi ve admin). Tarih, saat ve isim indirilen dosyanın adı için.
drop function if exists public.get_receipt(uuid);
create function public.get_receipt(p_booking_id uuid)
returns table (path text, mime text, size_bytes int, uploaded_at timestamptz, local_date date, local_time time, name text)
language sql stable security definer set search_path = public as $$
  select r.path, r.mime, r.size_bytes, r.uploaded_at, se.local_date, se.local_time, p.name
  from public.booking_receipts r
  join public.bookings b on b.id = r.booking_id
  join public.sessions se on se.id = b.session_id
  join public.profiles p on p.id = b.user_id
  where r.booking_id = p_booking_id and r.purged_at is null
    and auth.uid() is not null
    and (b.user_id = auth.uid() or public.is_admin())
$$;

drop function if exists public.admin_day(date);
create function public.admin_day(p_date date)
returns table (
  session_id     uuid,
  local_time     time,
  starts_at      timestamptz,
  is_closed      boolean,
  closure_reason text,
  booking_id     uuid,
  user_id        uuid,
  name           text,
  email          text,
  phone          text,
  player_count   int,
  approved       boolean,
  receipt_mime   text,
  receipt_purged boolean
)
language plpgsql stable security definer set search_path = public as $$
#variable_conflict use_column
begin
  perform public.assert_admin();
  return query
  select se.id, se.local_time, se.starts_at,
         c.session_id is not null, c.reason,
         b.id, p.id, p.name, p.email, p.phone,
         (select count(*)::int from public.booking_players bp where bp.booking_id = b.id),
         b.approved_at is not null,
         case when r.purged_at is null then r.mime end,
         r.purged_at is not null
  from public.sessions se
  left join public.closures c on c.session_id = se.id
  left join public.bookings b on b.session_id = se.id and b.status = 'active'
  left join public.profiles p on p.id = b.user_id
  left join public.booking_receipts r on r.booking_id = b.id
  where se.local_date = p_date
  order by se.starts_at;
end;
$$;

-- Dosyası duran dekontlar. 30 günün tamamı görünsün ki silinmeden önce indirilebilsin.
create or replace function public.admin_recent_receipts()
returns table (
  booking_id  uuid,
  local_date  date,
  local_time  time,
  name        text,
  mime        text,
  size_bytes  int,
  uploaded_at timestamptz
)
language plpgsql stable security definer set search_path = public as $$
#variable_conflict use_column
begin
  perform public.assert_admin();
  return query
  select b.id, se.local_date, se.local_time, p.name, r.mime, r.size_bytes, r.uploaded_at
  from public.booking_receipts r
  join public.bookings b on b.id = r.booking_id
  join public.sessions se on se.id = b.session_id
  join public.profiles p on p.id = b.user_id
  where r.purged_at is null
  order by r.uploaded_at desc
  limit 600;
end;
$$;

-- Yetkiler: temizlik fonksiyonları yalnızca sunucuya (secret key) açık.
revoke execute on function
  public.receipt_keep(), public.receipts_to_purge(int), public.mark_receipts_purged(text[]), public.receipt_replaced()
from public, anon, authenticated;
grant execute on function public.receipts_to_purge(int), public.mark_receipts_purged(text[]) to service_role;

revoke execute on function
  public.get_my_bookings(), public.admin_member_bookings(uuid), public.get_receipt(uuid),
  public.admin_day(date), public.admin_recent_receipts()
from public, anon, authenticated;
grant execute on function
  public.get_my_bookings(), public.admin_member_bookings(uuid), public.get_receipt(uuid),
  public.admin_day(date), public.admin_recent_receipts()
to authenticated;

commit;
