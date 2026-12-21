-- Mevcut veritabanı için güncelleme: rezervasyon isteği + admin onayı, otomatik onay ayarı,
-- web bildirimi abonelikleri, dekont (resim/PDF) ve telefon numarası.
-- Supabase SQL Editor'de TEK SEFERDE çalıştırın. Kodu yayına almadan ÖNCE çalıştırılmalıdır.
--
-- Model:
--   * Rezervasyon artık bir istektir: bookings.approved_at boşsa "onay bekliyor".
--     Bekleyen istek de saati tutar (status = 'active'); başkası aynı saati isteyemez.
--     Admin onaylarsa approved_at dolar; reddederse status = 'cancelled_by_admin' olur ve saat boşalır.
--   * settings.auto_approve açıksa yeni istekler anında onaylanır (eski davranış).
--   * Dekont: onaylı rezervasyonun sahibi (veya admin) resim/PDF yükler. Dosya özel bir Storage
--     kovasında (receipts) durur; tarayıcıya sadece kısa ömürlü imzalı bağlantı verilir.
--     Seansı biten ve dekontu olmayan rezervasyonları admin Yönetim → Dekontlar'da görür ve takip eder.

-- ---------------------------------------------------------------------
-- 1. Tablo değişiklikleri
-- ---------------------------------------------------------------------

alter table public.settings add column if not exists auto_approve boolean not null default false;

-- Güncellemeden önceki rezervasyonlar onaylı sayılır. Sadece sütun ilk eklendiğinde yapılır;
-- dosya tekrar çalıştırılırsa bekleyen istekler yanlışlıkla onaylanmaz.
do $$
begin
  if not exists (select 1 from information_schema.columns
                 where table_schema = 'public' and table_name = 'bookings' and column_name = 'approved_at') then
    alter table public.bookings add column approved_at timestamptz;
    update public.bookings set approved_at = created_at where status = 'active';
  end if;
end;
$$;
alter table public.bookings add column if not exists receipt_reminders int not null default 0;
alter table public.bookings add column if not exists receipt_reminded_at timestamptz;

-- Telefon: uluslararası biçimde saklanır (+905321234567). Uygulama normalleştirir.
alter table public.profiles add column if not exists phone text
  check (phone is null or phone ~ '^\+[1-9][0-9]{9,14}$');

create index if not exists bookings_pending_idx on public.bookings (created_at)
  where status = 'active' and approved_at is null;

-- Web bildirimi abonelikleri (tarayıcı başına bir satır). Sadece sunucu (secret key) okur.
create table if not exists public.push_subscriptions (
  endpoint   text primary key check (endpoint ~ '^https://' and char_length(endpoint) <= 1000),
  user_id    uuid not null references public.profiles(id) on delete cascade,
  p256dh     text not null check (char_length(p256dh) <= 200),
  auth       text not null check (char_length(auth) <= 100),
  created_at timestamptz not null default now()
);
create index if not exists push_subscriptions_user_idx on public.push_subscriptions (user_id);
alter table public.push_subscriptions enable row level security;
revoke all on public.push_subscriptions from anon, authenticated;
grant select, delete on public.push_subscriptions to service_role;

-- Dekont: rezervasyon başına bir dosya (yenisi yüklenirse eskisinin yerini alır).
create table if not exists public.booking_receipts (
  booking_id  uuid primary key references public.bookings(id) on delete cascade,
  path        text not null check (char_length(path) <= 200),
  mime        text not null check (mime in ('image/jpeg', 'image/png', 'image/webp', 'application/pdf')),
  size_bytes  int  not null check (size_bytes between 1 and 4194304),
  uploaded_by uuid references public.profiles(id) on delete set null,
  uploaded_at timestamptz not null default now()
);
alter table public.booking_receipts enable row level security;
revoke all on public.booking_receipts from anon, authenticated;

-- Özel Storage kovası. Politika YOK: anon/authenticated erişemez, sadece sunucu (secret key) okur/yazar.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('receipts', 'receipts', false, 4194304,
        array['image/jpeg', 'image/png', 'image/webp', 'application/pdf'])
on conflict (id) do nothing;

-- ---------------------------------------------------------------------
-- 2. Üye fonksiyonları (dönüş tipi değişenler önce silinir)
-- ---------------------------------------------------------------------

drop function if exists public.get_week(date);
create function public.get_week(p_week_start date)
returns table (
  session_id      uuid,
  local_date      date,
  local_time      time,
  starts_at       timestamptz,
  is_booked       boolean,
  is_closed       boolean,
  closure_reason  text,
  my_booking_id   uuid,
  my_player_count int,
  my_pending      boolean,
  opens_on        date
)
language sql stable security definer set search_path = public as $$
  select se.id, se.local_date, se.local_time, se.starts_at,
         exists (select 1 from public.bookings b where b.session_id = se.id and b.status = 'active'),
         c.session_id is not null,
         c.reason,
         mb.id,
         (select count(*)::int from public.booking_players bp where bp.booking_id = mb.id),
         mb.id is not null and mb.approved_at is null,
         se.local_date - st.booking_window_days
  from public.settings st
  join public.sessions se on se.local_date between p_week_start and p_week_start + 6
  left join public.closures c on c.session_id = se.id
  left join public.bookings mb
         on mb.session_id = se.id and mb.user_id = auth.uid() and mb.status = 'active'
  where st.id = 1 and auth.uid() is not null
  order by se.starts_at
$$;

drop function if exists public.get_my_bookings();
create function public.get_my_bookings()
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
         r.mime, r.uploaded_at
  from public.bookings b
  join public.sessions se on se.id = b.session_id
  left join public.booking_receipts r on r.booking_id = b.id
  where b.user_id = auth.uid()
  order by se.starts_at desc
  limit 100
$$;

-- Rezervasyon isteği. Otomatik onay açıksa anında onaylanır. Dönüş: rezervasyon id.
create or replace function public.book_session(p_session_id uuid, p_others text[])
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_uid     uuid := auth.uid();
  v_set     public.settings;
  v_session public.sessions;
  v_others  text[];
  v_count   int;
  v_id      uuid;
begin
  if v_uid is null then raise exception 'not_authenticated'; end if;

  perform 1 from public.profiles where id = v_uid for update;
  if not found then raise exception 'profile_not_found'; end if;

  select * into v_set from public.settings where id = 1 for share;

  select * into v_session from public.sessions where id = p_session_id for update;
  if not found then raise exception 'session_not_found'; end if;

  if v_session.starts_at <= now() then raise exception 'session_started'; end if;
  if v_session.local_date > public.tr_today() + v_set.booking_window_days then
    raise exception 'not_open_yet';
  end if;
  if exists (select 1 from public.closures c where c.session_id = p_session_id) then
    raise exception 'session_closed';
  end if;
  if exists (select 1 from public.bookings b where b.session_id = p_session_id and b.status = 'active') then
    raise exception 'pitch_taken';
  end if;

  if v_set.max_active_bookings > 0 then
    select count(*) into v_count
      from public.bookings b join public.sessions se on se.id = b.session_id
     where b.user_id = v_uid and b.status = 'active' and se.starts_at > now();
    if v_count >= v_set.max_active_bookings then raise exception 'active_limit_reached'; end if;
  end if;

  v_others := public.normalize_players(p_others);

  insert into public.bookings (session_id, user_id, approved_at)
  values (p_session_id, v_uid, case when v_set.auto_approve then now() end)
  returning id into v_id;

  perform public.write_players(v_id, v_uid, v_others);
  return v_id;
end;
$$;

-- İptal: bekleyen istek, seans başlayana kadar her zaman geri çekilebilir;
-- onaylı rezervasyon için en geç iptal süresi geçerlidir.
create or replace function public.cancel_booking(p_booking_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_uid      uuid := auth.uid();
  v_starts   timestamptz;
  v_approved timestamptz;
  v_hours    int;
begin
  if v_uid is null then raise exception 'not_authenticated'; end if;

  select se.starts_at, b.approved_at into v_starts, v_approved
    from public.bookings b join public.sessions se on se.id = b.session_id
   where b.id = p_booking_id and b.user_id = v_uid and b.status = 'active'
   for update of b;
  if not found then raise exception 'booking_not_found'; end if;

  select s.min_cancel_hours into v_hours from public.settings s where s.id = 1;
  if v_starts <= now() then raise exception 'session_started'; end if;
  if v_approved is not null and v_starts - now() < make_interval(hours => v_hours) then
    raise exception 'cancel_too_late';
  end if;

  update public.bookings
     set status = 'cancelled_by_user', cancelled_at = now()
   where id = p_booking_id;
end;
$$;

-- Telefon numarası (boş = sil). Biçim uygulamada normalleştirilir, burada tekrar kontrol edilir.
create or replace function public.update_my_phone(p_phone text)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_uid   uuid := auth.uid();
  v_phone text := nullif(btrim(coalesce(p_phone, '')), '');
begin
  if v_uid is null then raise exception 'not_authenticated'; end if;
  if v_phone is not null and v_phone !~ '^\+[1-9][0-9]{9,14}$' then raise exception 'invalid_phone'; end if;
  update public.profiles set phone = v_phone where id = v_uid;
end;
$$;

-- Web bildirimi aboneliği: sadece kendi adına. Aynı tarayıcı başka hesaba geçerse satır o hesaba taşınır.
create or replace function public.save_push_subscription(p_endpoint text, p_p256dh text, p_auth text)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_uid   uuid := auth.uid();
  v_count int;
begin
  if v_uid is null then raise exception 'not_authenticated'; end if;
  if p_endpoint is null or p_endpoint !~ '^https://' or char_length(p_endpoint) > 1000
     or p_p256dh is null or char_length(p_p256dh) not between 20 and 200
     or p_auth is null or char_length(p_auth) not between 8 and 100 then
    raise exception 'invalid_subscription';
  end if;
  perform 1 from public.profiles where id = v_uid for update;
  select count(*) into v_count from public.push_subscriptions where user_id = v_uid and endpoint <> p_endpoint;
  if v_count >= 10 then raise exception 'too_many_devices'; end if;
  insert into public.push_subscriptions (endpoint, user_id, p256dh, auth)
  values (p_endpoint, v_uid, p_p256dh, p_auth)
  on conflict (endpoint) do update set user_id = excluded.user_id, p256dh = excluded.p256dh,
                                       auth = excluded.auth, created_at = now();
end;
$$;

create or replace function public.delete_push_subscription(p_endpoint text)
returns void language sql security definer set search_path = public as $$
  delete from public.push_subscriptions where endpoint = p_endpoint and user_id = auth.uid();
$$;

-- ---------------------------------------------------------------------
-- 3. Dekont
-- ---------------------------------------------------------------------

-- Yükleme yetkisi: rezervasyonun sahibi ya da admin; rezervasyon aktif ve onaylı olmalı.
-- Dosya yüklenmeden önce çağrılır (yetkisiz kişi Storage'a hiçbir şey yazdıramaz).
create or replace function public.prepare_receipt_upload(p_booking_id uuid)
returns void language plpgsql stable security definer set search_path = public as $$
declare
  v_uid      uuid := auth.uid();
  v_owner    uuid;
  v_approved timestamptz;
begin
  if v_uid is null then raise exception 'not_authenticated'; end if;
  select b.user_id, b.approved_at into v_owner, v_approved
    from public.bookings b where b.id = p_booking_id and b.status = 'active';
  if not found or (v_owner <> v_uid and not public.is_admin()) then raise exception 'booking_not_found'; end if;
  if v_approved is null then raise exception 'booking_not_approved'; end if;
end;
$$;

-- Yüklenen dosyayı kaydeder; varsa eski dosyanın yolunu döndürür (sunucu onu Storage'dan siler).
create or replace function public.attach_receipt(p_booking_id uuid, p_path text, p_mime text, p_size int)
returns text language plpgsql security definer set search_path = public as $$
declare
  v_uid   uuid := auth.uid();
  v_owner uuid;
  v_old   text;
begin
  perform public.prepare_receipt_upload(p_booking_id);
  if p_path is null or p_path !~ ('^' || p_booking_id::text || '/[0-9a-f-]{36}\.(jpg|png|webp|pdf)$') then
    raise exception 'invalid_input';
  end if;
  if p_mime not in ('image/jpeg', 'image/png', 'image/webp', 'application/pdf')
     or p_size is null or p_size < 1 or p_size > 4194304 then
    raise exception 'invalid_receipt';
  end if;

  select user_id into v_owner from public.bookings where id = p_booking_id for update;
  select path into v_old from public.booking_receipts where booking_id = p_booking_id;

  insert into public.booking_receipts (booking_id, path, mime, size_bytes, uploaded_by)
  values (p_booking_id, p_path, p_mime, p_size, v_uid)
  on conflict (booking_id) do update
    set path = excluded.path, mime = excluded.mime, size_bytes = excluded.size_bytes,
        uploaded_by = excluded.uploaded_by, uploaded_at = now();

  if v_owner <> v_uid then
    perform public.admin_log('upload_receipt', v_owner, jsonb_build_object('booking_id', p_booking_id));
  end if;
  return v_old;
end;
$$;

-- Dekont bilgisi: yalnızca rezervasyonun sahibi ve admin görebilir. Dosyanın kendisi imzalı bağlantıyla açılır.
create or replace function public.get_receipt(p_booking_id uuid)
returns table (path text, mime text, size_bytes int, uploaded_at timestamptz)
language sql stable security definer set search_path = public as $$
  select r.path, r.mime, r.size_bytes, r.uploaded_at
  from public.booking_receipts r
  join public.bookings b on b.id = r.booking_id
  where r.booking_id = p_booking_id
    and auth.uid() is not null
    and (b.user_id = auth.uid() or public.is_admin())
$$;

-- ---------------------------------------------------------------------
-- 4. Admin fonksiyonları
-- ---------------------------------------------------------------------

drop function if exists public.admin_overview();
create function public.admin_overview()
returns table (
  member_count      int,
  today_bookings    int,
  week_bookings     int,
  upcoming_bookings int,
  pending_requests  int,
  missing_receipts  int
)
language plpgsql stable security definer set search_path = public as $$
#variable_conflict use_column
declare
  v_today date := public.tr_today();
  v_week  date := date_trunc('week', public.tr_today())::date;
begin
  perform public.assert_admin();
  return query select
    (select count(*)::int from public.profiles),
    (select count(*)::int from public.bookings b join public.sessions se on se.id = b.session_id
      where b.status = 'active' and b.approved_at is not null and se.local_date = v_today),
    (select count(*)::int from public.bookings b join public.sessions se on se.id = b.session_id
      where b.status = 'active' and b.approved_at is not null and se.local_date between v_week and v_week + 6),
    (select count(*)::int from public.bookings b join public.sessions se on se.id = b.session_id
      where b.status = 'active' and b.approved_at is not null and se.starts_at > now()),
    (select count(*)::int from public.bookings b join public.sessions se on se.id = b.session_id
      where b.status = 'active' and b.approved_at is null and se.starts_at > now()),
    (select count(*)::int from public.bookings b join public.sessions se on se.id = b.session_id
      where b.status = 'active' and b.approved_at is not null
        and se.starts_at + interval '1 hour' <= now() and se.starts_at > now() - interval '60 days'
        and not exists (select 1 from public.booking_receipts r where r.booking_id = b.id));
end;
$$;

drop function if exists public.admin_list_members(text);
create function public.admin_list_members(p_query text)
returns table (
  id              uuid,
  name            text,
  email           text,
  phone           text,
  is_admin        boolean,
  created_at      timestamptz,
  active_bookings int,
  total_bookings  int
)
language plpgsql stable security definer set search_path = public as $$
#variable_conflict use_column
declare
  v_q    text := nullif(trim(coalesce(p_query, '')), '');
  v_like text;
begin
  perform public.assert_admin();
  if v_q is not null then
    v_like := '%' || replace(replace(replace(left(v_q, 100), '\', '\\'), '%', '\%'), '_', '\_') || '%';
  end if;

  return query
  select p.id, p.name, p.email, p.phone, p.is_admin, p.created_at,
         (select count(*)::int from public.bookings b join public.sessions se on se.id = b.session_id
           where b.user_id = p.id and b.status = 'active' and se.starts_at > now()),
         (select count(*)::int from public.bookings b where b.user_id = p.id and b.status = 'active')
  from public.profiles p
  where v_like is null or p.name ilike v_like or p.email ilike v_like or coalesce(p.phone, '') ilike v_like
  order by p.name
  limit 200;
end;
$$;

drop function if exists public.admin_get_member(uuid);
create function public.admin_get_member(p_user_id uuid)
returns table (id uuid, name text, email text, phone text, is_admin boolean)
language plpgsql stable security definer set search_path = public as $$
#variable_conflict use_column
begin
  perform public.assert_admin();
  return query select p.id, p.name, p.email, p.phone, p.is_admin from public.profiles p where p.id = p_user_id;
end;
$$;

drop function if exists public.admin_member_bookings(uuid);
create function public.admin_member_bookings(p_user_id uuid)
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
         b.approved_at is not null, r.mime, r.uploaded_at
  from public.bookings b
  join public.sessions se on se.id = b.session_id
  left join public.booking_receipts r on r.booking_id = b.id
  where b.user_id = p_user_id
  order by se.starts_at desc
  limit 30;
end;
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
  receipt_mime   text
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
         r.mime
  from public.sessions se
  left join public.closures c on c.session_id = se.id
  left join public.bookings b on b.session_id = se.id and b.status = 'active'
  left join public.profiles p on p.id = b.user_id
  left join public.booking_receipts r on r.booking_id = b.id
  where se.local_date = p_date
  order by se.starts_at;
end;
$$;

-- Bekleyen istekler (seansı henüz başlamamış olanlar), en yakın seans önce.
create or replace function public.admin_pending_requests()
returns table (
  booking_id   uuid,
  starts_at    timestamptz,
  local_date   date,
  local_time   time,
  user_id      uuid,
  name         text,
  email        text,
  phone        text,
  player_count int,
  requested_at timestamptz
)
language plpgsql stable security definer set search_path = public as $$
#variable_conflict use_column
begin
  perform public.assert_admin();
  return query
  select b.id, se.starts_at, se.local_date, se.local_time, p.id, p.name, p.email, p.phone,
         (select count(*)::int from public.booking_players bp where bp.booking_id = b.id),
         b.created_at
  from public.bookings b
  join public.sessions se on se.id = b.session_id
  join public.profiles p on p.id = b.user_id
  where b.status = 'active' and b.approved_at is null and se.starts_at > now()
  order by se.starts_at
  limit 200;
end;
$$;

-- İsteği onaylar; e-posta/bildirim için rezervasyon sahibini döndürür.
create or replace function public.admin_approve_booking(p_booking_id uuid)
returns table (
  booking_id uuid,
  user_id    uuid,
  email      text,
  name       text,
  local_date date,
  local_time time
)
language plpgsql security definer set search_path = public as $$
#variable_conflict use_column
declare
  v_starts timestamptz;
begin
  perform public.assert_admin();
  select se.starts_at into v_starts
    from public.bookings b join public.sessions se on se.id = b.session_id
   where b.id = p_booking_id and b.status = 'active' and b.approved_at is null
   for update of b;
  if not found then raise exception 'request_not_found'; end if;
  if v_starts <= now() then raise exception 'session_started'; end if;

  update public.bookings set approved_at = now(), updated_at = now() where id = p_booking_id;
  perform public.admin_log('approve_booking', null, jsonb_build_object('booking_id', p_booking_id));

  return query
  select b.id, b.user_id, p.email, p.name, se.local_date, se.local_time
  from public.bookings b
  join public.profiles p on p.id = b.user_id
  join public.sessions se on se.id = b.session_id
  where b.id = p_booking_id;
end;
$$;

-- İsteği reddeder; saat boşa çıkar.
create or replace function public.admin_reject_booking(p_booking_id uuid, p_reason text)
returns table (
  booking_id uuid,
  user_id    uuid,
  email      text,
  name       text,
  local_date date,
  local_time time
)
language plpgsql security definer set search_path = public as $$
#variable_conflict use_column
declare
  v_reason text := trim(p_reason);
begin
  perform public.assert_admin();
  if v_reason is null or char_length(v_reason) < 2 or char_length(v_reason) > 200 then
    raise exception 'invalid_reason';
  end if;

  update public.bookings
     set status = 'cancelled_by_admin', cancel_reason = v_reason, cancelled_at = now()
   where id = p_booking_id and status = 'active' and approved_at is null;
  if not found then raise exception 'request_not_found'; end if;

  perform public.admin_log('reject_booking', null,
    jsonb_build_object('booking_id', p_booking_id, 'reason', v_reason));

  return query
  select b.id, b.user_id, p.email, p.name, se.local_date, se.local_time
  from public.bookings b
  join public.profiles p on p.id = b.user_id
  join public.sessions se on se.id = b.session_id
  where b.id = p_booking_id;
end;
$$;

-- Seansı biten, onaylı, dekontu olmayan rezervasyonlar (son 60 gün).
create or replace function public.admin_missing_receipts()
returns table (
  booking_id   uuid,
  starts_at    timestamptz,
  local_date   date,
  local_time   time,
  user_id      uuid,
  name         text,
  email        text,
  phone        text,
  player_count int,
  reminders    int,
  reminded_at  timestamptz
)
language plpgsql stable security definer set search_path = public as $$
#variable_conflict use_column
begin
  perform public.assert_admin();
  return query
  select b.id, se.starts_at, se.local_date, se.local_time, p.id, p.name, p.email, p.phone,
         (select count(*)::int from public.booking_players bp where bp.booking_id = b.id),
         b.receipt_reminders, b.receipt_reminded_at
  from public.bookings b
  join public.sessions se on se.id = b.session_id
  join public.profiles p on p.id = b.user_id
  where b.status = 'active' and b.approved_at is not null
    and se.starts_at + interval '1 hour' <= now()
    and se.starts_at > now() - interval '60 days'
    and not exists (select 1 from public.booking_receipts r where r.booking_id = b.id)
  order by se.starts_at desc
  limit 200;
end;
$$;

-- Son yüklenen dekontlar.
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
  order by r.uploaded_at desc
  limit 50;
end;
$$;

-- Admin'in elle gönderdiği hatırlatma: sayacı artırır, e-posta için kişiyi döndürür.
create or replace function public.admin_mark_reminded(p_booking_id uuid)
returns table (
  booking_id uuid,
  user_id    uuid,
  email      text,
  name       text,
  local_date date,
  local_time time
)
language plpgsql security definer set search_path = public as $$
#variable_conflict use_column
begin
  perform public.assert_admin();
  update public.bookings b
     set receipt_reminders = b.receipt_reminders + 1, receipt_reminded_at = now()
   where b.id = p_booking_id and b.status = 'active' and b.approved_at is not null
     and not exists (select 1 from public.booking_receipts r where r.booking_id = b.id);
  if not found then raise exception 'booking_not_found'; end if;
  perform public.admin_log('remind_receipt', null, jsonb_build_object('booking_id', p_booking_id));

  return query
  select b.id, b.user_id, p.email, p.name, se.local_date, se.local_time
  from public.bookings b
  join public.profiles p on p.id = b.user_id
  join public.sessions se on se.id = b.session_id
  where b.id = p_booking_id;
end;
$$;

-- Ayarlar: otomatik onay eklendi. Açılınca bekleyen istekler de onaylanır.
drop function if exists public.admin_update_settings(time, time, time, time, int, int, int, int, int);
drop function if exists public.admin_update_settings(time, time, time, time, int, int, int, int, int, boolean);
create function public.admin_update_settings(
  p_weekday_start       time,
  p_weekday_end         time,
  p_weekend_start       time,
  p_weekend_end         time,
  p_booking_window_days int,
  p_min_players         int,
  p_max_players         int,
  p_min_cancel_hours    int,
  p_max_active_bookings int,
  p_auto_approve        boolean
)
returns int language plpgsql security definer set search_path = public as $$
declare
  v_approved int := 0;
begin
  perform public.assert_admin();
  perform 1 from public.settings where id = 1 for update;

  if extract(minute from p_weekday_start) <> 0 or extract(minute from p_weekday_end) <> 0
     or extract(minute from p_weekend_start) <> 0 or extract(minute from p_weekend_end) <> 0 then
    raise exception 'times_must_be_on_the_hour';
  end if;
  if p_weekday_start >= p_weekday_end or p_weekend_start >= p_weekend_end then
    raise exception 'invalid_hours';
  end if;
  if p_min_players > p_max_players then raise exception 'invalid_player_range'; end if;

  update public.settings set
    weekday_start       = p_weekday_start,
    weekday_end         = p_weekday_end,
    weekend_start       = p_weekend_start,
    weekend_end         = p_weekend_end,
    booking_window_days = p_booking_window_days,
    min_players         = p_min_players,
    max_players         = p_max_players,
    min_cancel_hours    = p_min_cancel_hours,
    max_active_bookings = p_max_active_bookings,
    auto_approve        = coalesce(p_auto_approve, false)
  where id = 1;

  if coalesce(p_auto_approve, false) then
    update public.bookings b set approved_at = now(), updated_at = now()
      from public.sessions se
     where se.id = b.session_id and b.status = 'active' and b.approved_at is null and se.starts_at > now();
    get diagnostics v_approved = row_count;
  end if;

  perform public.admin_log('update_settings', null, jsonb_build_object(
    'weekday', p_weekday_start::text || '-' || p_weekday_end::text,
    'weekend', p_weekend_start::text || '-' || p_weekend_end::text,
    'booking_window_days', p_booking_window_days,
    'players', p_min_players::text || '-' || p_max_players::text,
    'min_cancel_hours', p_min_cancel_hours,
    'max_active_bookings', p_max_active_bookings,
    'auto_approve', coalesce(p_auto_approve, false),
    'auto_approved_pending', v_approved));

  perform public.generate_sessions();
  return v_approved;
end;
$$;

-- ---------------------------------------------------------------------
-- 5. Yetkiler
-- ---------------------------------------------------------------------

revoke execute on all functions in schema public from public, anon, authenticated;

grant execute on function
  public.is_admin(),
  public.get_week(date),
  public.get_my_bookings(),
  public.get_booking_players(uuid),
  public.get_settings(),
  public.book_session(uuid, text[]),
  public.update_booking_players(uuid, text[]),
  public.cancel_booking(uuid),
  public.update_my_name(text),
  public.update_my_phone(text),
  public.submit_feedback(text),
  public.save_push_subscription(text, text, text),
  public.delete_push_subscription(text),
  public.prepare_receipt_upload(uuid),
  public.attach_receipt(uuid, text, text, int),
  public.get_receipt(uuid),
  public.admin_overview(),
  public.admin_list_members(text),
  public.admin_get_member(uuid),
  public.admin_member_bookings(uuid),
  public.admin_set_admin(uuid, boolean),
  public.admin_prepare_delete(uuid),
  public.admin_day(date),
  public.admin_booking_players(uuid),
  public.admin_close(uuid, text),
  public.admin_close_day(date, text),
  public.admin_reopen(uuid),
  public.admin_cancel_booking(uuid, text),
  public.admin_update_settings(time, time, time, time, int, int, int, int, int, boolean),
  public.admin_pending_requests(),
  public.admin_approve_booking(uuid),
  public.admin_reject_booking(uuid, text),
  public.admin_missing_receipts(),
  public.admin_recent_receipts(),
  public.admin_mark_reminded(uuid),
  public.get_lineup(uuid),
  public.save_lineup(uuid, jsonb)
to authenticated;

