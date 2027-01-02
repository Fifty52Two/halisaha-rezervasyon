-- Mevcut veritabanı için güncelleme: önce ödeme ve dekont, sonra saha isteği.
-- 07_guvenlik.sql'den SONRA, Supabase SQL Editor'de TEK SEFERDE çalıştırın; kodu canlıya almadan ÖNCE.
-- Tekrar çalıştırılabilir.
--
--   * settings.require_receipt = false ile gelir: bugünkü akış değişmez, eski kod çalışmaya devam eder.
--     Yönetim → Ayarlar'da IBAN ve alıcı adı girilip "Önce dekont iste" açılınca yeni akış başlar.
--   * Yeni akış: üye saati ve oyuncuları seçer → hold_session saati birkaç dakika onun için tutar →
--     ödeme yapıp dekontu seçer → book_session isteği ve dekontu AYNI işlemde kaydeder.
--     Dekontsuz istek hiçbir zaman oluşmaz.
--   * slot_holds: biri ödeme yaparken saat başkasına gitmesin. Kişi başına tek saat tutulur; süresi dolan
--     kişi aynı saati hemen yeniden tutamaz (bir hesap sahayı sürekli kilitleyemez).

begin;

-- ---------------------------------------------------------------------
-- 1. Tablolar
-- ---------------------------------------------------------------------

alter table public.settings
  add column if not exists require_receipt  boolean not null default false,
  add column if not exists pay_iban         text check (pay_iban ~ '^TR[0-9]{24}$'),
  add column if not exists pay_name         text check (char_length(pay_name) between 2 and 100),
  -- Havale açıklaması şablonu: {ad}, {tarih}, {saat}. Boşsa uygulamadaki varsayılan kullanılır.
  add column if not exists pay_description  text check (char_length(pay_description) between 2 and 200),
  add column if not exists pay_note         text check (char_length(pay_note) between 1 and 500),
  add column if not exists pay_hold_minutes int not null default 15 check (pay_hold_minutes between 5 and 60);

alter table public.settings drop constraint if exists settings_payment_info;
alter table public.settings add constraint settings_payment_info
  check (not require_receipt or (pay_iban is not null and pay_name is not null));

create table if not exists public.slot_holds (
  session_id uuid not null references public.sessions(id) on delete cascade,
  user_id    uuid not null references public.profiles(id) on delete cascade,
  expires_at timestamptz not null,
  primary key (session_id, user_id)
);
create index if not exists slot_holds_user_idx on public.slot_holds (user_id);
alter table public.slot_holds enable row level security;
revoke all on public.slot_holds from anon, authenticated;

-- ---------------------------------------------------------------------
-- 2. Üye fonksiyonları
-- ---------------------------------------------------------------------

-- is_held: saati şu an başka biri ödeme yapmak için tutuyor (kim olduğu dönmez).
drop function if exists public.get_week(date);
create function public.get_week(p_week_start date)
returns table (
  session_id      uuid,
  local_date      date,
  local_time      time,
  starts_at       timestamptz,
  is_booked       boolean,
  is_held         boolean,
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
         st.require_receipt and exists (select 1 from public.slot_holds h
                   where h.session_id = se.id and h.user_id <> auth.uid() and h.expires_at > now()),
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

-- Kullanıcı bu saati şu an alabilir mi? Ortak kontroller (hold_session ve book_session).
-- Kilit sırası: kullanıcı → ayarlar → seans. Ayar satırını döndürür. Dışarıya kapalı.
create or replace function public.check_bookable(p_session_id uuid)
returns public.settings language plpgsql security definer set search_path = public as $$
declare
  v_uid     uuid := auth.uid();
  v_me      public.profiles;
  v_set     public.settings;
  v_session public.sessions;
  v_count   int;
begin
  if v_uid is null then raise exception 'not_authenticated'; end if;

  select * into v_me from public.profiles where id = v_uid for update;
  if not found then raise exception 'profile_not_found'; end if;
  if v_me.phone is null then raise exception 'phone_required'; end if;
  if position(' ' in v_me.name) = 0 then raise exception 'invalid_name'; end if;

  -- Kötüye kullanım sınırları (admin hariç): 24 saatte 10 yeni istek, aynı anda 3 bekleyen istek.
  if not v_me.is_admin then
    select count(*) into v_count from public.bookings b
     where b.user_id = v_uid and b.created_at > now() - interval '24 hours';
    if v_count >= 10 then raise exception 'too_many_requests'; end if;

    select count(*) into v_count
      from public.bookings b join public.sessions se on se.id = b.session_id
     where b.user_id = v_uid and b.status = 'active' and b.approved_at is null and se.starts_at > now();
    if v_count >= 3 then raise exception 'too_many_pending'; end if;
  end if;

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
  if v_set.require_receipt and exists (select 1 from public.slot_holds h
       where h.session_id = p_session_id and h.user_id <> v_uid and h.expires_at > now()) then
    raise exception 'pitch_held';
  end if;

  if v_set.max_active_bookings > 0 then
    select count(*) into v_count
      from public.bookings b join public.sessions se on se.id = b.session_id
     where b.user_id = v_uid and b.status = 'active' and se.starts_at > now();
    if v_count >= v_set.max_active_bookings then raise exception 'active_limit_reached'; end if;
  end if;

  return v_set;
end;
$$;

-- Ödeme adımı açılınca saati pay_hold_minutes kadar bu kullanıcı için tutar. Dönüş: bitiş zamanı;
-- NULL ise saat tutulamadı (süresi yeni doldu) ama boş olduğu sürece istek yine gönderilebilir.
create or replace function public.hold_session(p_session_id uuid, p_others text[])
returns timestamptz language plpgsql security definer set search_path = public as $$
declare
  v_uid   uuid := auth.uid();
  v_set   public.settings;
  v_until timestamptz;
begin
  -- Oyuncu listesi hatalıysa kullanıcı bunu ödemeden önce öğrensin.
  perform public.normalize_players(p_others);
  v_set := public.check_bookable(p_session_id);
  if not v_set.require_receipt then raise exception 'invalid_input'; end if;

  delete from public.slot_holds h using public.sessions se where se.id = h.session_id and se.starts_at <= now();
  update public.slot_holds set expires_at = now()
   where user_id = v_uid and session_id <> p_session_id and expires_at > now();

  insert into public.slot_holds as h (session_id, user_id, expires_at)
  values (p_session_id, v_uid, now() + make_interval(mins => v_set.pay_hold_minutes))
  on conflict (session_id, user_id) do update set expires_at = excluded.expires_at
    where h.expires_at <= now() - make_interval(mins => v_set.pay_hold_minutes);

  select h.expires_at into v_until from public.slot_holds h
   where h.session_id = p_session_id and h.user_id = v_uid and h.expires_at > now();
  return v_until;
end;
$$;

-- Saha isteği. Dekont zorunluysa dosya önce sunucu tarafından özel kovaya "<kullanıcı>/<uuid>.<uzantı>"
-- adıyla yazılır, burada istekle birlikte tek işlemde kaydedilir. Otomatik onay açıksa anında onaylanır.
drop function if exists public.book_session(uuid, text[]);
drop function if exists public.book_session(uuid, text[], text, text, int);
create function public.book_session(
  p_session_id   uuid,
  p_others       text[],
  p_receipt_path text default null,
  p_receipt_mime text default null,
  p_receipt_size int  default null
)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_uid    uuid := auth.uid();
  v_set    public.settings;
  v_others text[];
  v_id     uuid;
begin
  if v_uid is null then raise exception 'not_authenticated'; end if;

  -- Ucuz kontroller seans kilidinden önce: hatalı istek kimseyi bekletmesin.
  v_others := public.normalize_players(p_others);
  if p_receipt_path is not null then
    if p_receipt_path !~ ('^' || v_uid::text || '/[0-9a-f-]{36}\.(jpg|png|webp|pdf)$') then
      raise exception 'invalid_input';
    end if;
    if p_receipt_mime is null
       or p_receipt_mime not in ('image/jpeg', 'image/png', 'image/webp', 'application/pdf')
       or p_receipt_size is null or p_receipt_size < 1 or p_receipt_size > 4194304
       or exists (select 1 from public.booking_receipts r where r.path = p_receipt_path)
       or not exists (select 1 from storage.objects o where o.bucket_id = 'receipts' and o.name = p_receipt_path
                        and coalesce(o.metadata->>'mimetype', p_receipt_mime) = p_receipt_mime) then
      raise exception 'invalid_receipt';
    end if;
  end if;

  v_set := public.check_bookable(p_session_id);
  if v_set.require_receipt and p_receipt_path is null then raise exception 'receipt_required'; end if;

  insert into public.bookings (session_id, user_id, approved_at)
  values (p_session_id, v_uid, case when v_set.auto_approve then now() end)
  returning id into v_id;
  perform public.write_players(v_id, v_uid, v_others);

  if p_receipt_path is not null then
    insert into public.booking_receipts (booking_id, path, mime, size_bytes, uploaded_by)
    values (v_id, p_receipt_path, p_receipt_mime, p_receipt_size, v_uid);
  end if;
  delete from public.slot_holds where session_id = p_session_id and user_id = v_uid;
  return v_id;
end;
$$;

-- Sonradan dekont yükleme/değiştirme: sahibi ya da admin; rezervasyon aktif olmalı. Onay bekleyen istekte
-- sadece dekontla gelmişse (ya da dekont zorunluysa) izin verilir: yanlış dosya onaydan önce düzeltilebilir.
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
  if v_approved is null
     and not exists (select 1 from public.booking_receipts r where r.booking_id = p_booking_id)
     and not (select s.require_receipt from public.settings s where s.id = 1) then
    raise exception 'booking_not_approved';
  end if;
end;
$$;

-- ---------------------------------------------------------------------
-- 3. Admin fonksiyonları
-- ---------------------------------------------------------------------

-- Bekleyen istekler (seansı henüz başlamamış olanlar), en yakın seans önce. Dekontun türü de döner.
drop function if exists public.admin_pending_requests();
create function public.admin_pending_requests()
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
  requested_at timestamptz,
  receipt_mime text
)
language plpgsql stable security definer set search_path = public as $$
#variable_conflict use_column
begin
  perform public.assert_admin();
  return query
  select b.id, se.starts_at, se.local_date, se.local_time, p.id, p.name, p.email, p.phone,
         (select count(*)::int from public.booking_players bp where bp.booking_id = b.id),
         b.created_at, r.mime
  from public.bookings b
  join public.sessions se on se.id = b.session_id
  join public.profiles p on p.id = b.user_id
  left join public.booking_receipts r on r.booking_id = b.id
  where b.status = 'active' and b.approved_at is null and se.starts_at > now()
  order by se.starts_at
  limit 200;
end;
$$;

-- Ayarlar. Yeni ödeme parametreleri isteğe bağlı: NULL = değiştirme, '' = temizle.
-- Otomatik onay açılınca bekleyen istekler de onaylanır; dönüş onaylanan istek sayısıdır.
drop function if exists public.admin_update_settings(time, time, time, time, int, int, int, int, int, boolean);
drop function if exists public.admin_update_settings(time, time, time, time, int, int, int, int, int, boolean, boolean, text, text, text, text, int);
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
  p_auto_approve        boolean,
  p_require_receipt     boolean default null,
  p_pay_iban            text    default null,
  p_pay_name            text    default null,
  p_pay_description     text    default null,
  p_pay_note            text    default null,
  p_pay_hold_minutes    int     default null
)
returns int language plpgsql security definer set search_path = public as $$
declare
  v_old      public.settings;
  v_new      public.settings;
  v_approved int := 0;
begin
  perform public.assert_admin();
  select * into v_old from public.settings where id = 1 for update;

  if extract(minute from p_weekday_start) <> 0 or extract(minute from p_weekday_end) <> 0
     or extract(minute from p_weekend_start) <> 0 or extract(minute from p_weekend_end) <> 0 then
    raise exception 'times_must_be_on_the_hour';
  end if;
  if p_weekday_start >= p_weekday_end or p_weekend_start >= p_weekend_end then
    raise exception 'invalid_hours';
  end if;
  if p_min_players > p_max_players then raise exception 'invalid_player_range'; end if;

  v_new := v_old;
  v_new.require_receipt  := coalesce(p_require_receipt, v_old.require_receipt);
  v_new.pay_hold_minutes := coalesce(p_pay_hold_minutes, v_old.pay_hold_minutes);
  if p_pay_iban is not null then
    v_new.pay_iban := nullif(upper(regexp_replace(p_pay_iban, '\s', '', 'g')), '');
  end if;
  if p_pay_name is not null        then v_new.pay_name        := nullif(btrim(p_pay_name), ''); end if;
  if p_pay_description is not null then v_new.pay_description := nullif(btrim(p_pay_description), ''); end if;
  if p_pay_note is not null        then v_new.pay_note        := nullif(btrim(p_pay_note), ''); end if;

  if v_new.pay_iban is not null and v_new.pay_iban !~ '^TR[0-9]{24}$' then raise exception 'invalid_iban'; end if;
  if v_new.require_receipt and (v_new.pay_iban is null or v_new.pay_name is null) then
    raise exception 'payment_info_required';
  end if;

  -- Paranın gideceği hesap değişiyorsa yeni giriş şartı: çalınmış eski bir oturumla IBAN değiştirilemesin.
  if (v_new.pay_iban, v_new.pay_name) is distinct from (v_old.pay_iban, v_old.pay_name) then
    perform public.assert_recent_login();
    perform public.admin_log('update_payment_account', null, jsonb_build_object(
      'old_iban', v_old.pay_iban, 'new_iban', v_new.pay_iban,
      'old_name', v_old.pay_name, 'new_name', v_new.pay_name));
  end if;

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
    auto_approve        = coalesce(p_auto_approve, false),
    require_receipt     = v_new.require_receipt,
    pay_iban            = v_new.pay_iban,
    pay_name            = v_new.pay_name,
    pay_description     = v_new.pay_description,
    pay_note            = v_new.pay_note,
    pay_hold_minutes    = v_new.pay_hold_minutes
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
    'auto_approved_pending', v_approved,
    'require_receipt', v_new.require_receipt,
    'pay_hold_minutes', v_new.pay_hold_minutes));

  perform public.generate_sessions();
  return v_approved;
end;
$$;

-- ---------------------------------------------------------------------
-- 4. Yetkiler (check_bookable dışarıya kapalı)
-- ---------------------------------------------------------------------

revoke execute on function public.check_bookable(uuid) from public, anon, authenticated;

revoke execute on function
  public.get_week(date),
  public.hold_session(uuid, text[]),
  public.book_session(uuid, text[], text, text, int),
  public.prepare_receipt_upload(uuid),
  public.admin_pending_requests(),
  public.admin_update_settings(time, time, time, time, int, int, int, int, int, boolean, boolean, text, text, text, text, int)
from public, anon, authenticated;

grant execute on function
  public.get_week(date),
  public.hold_session(uuid, text[]),
  public.book_session(uuid, text[], text, text, int),
  public.prepare_receipt_upload(uuid),
  public.admin_pending_requests(),
  public.admin_update_settings(time, time, time, time, int, int, int, int, int, boolean, boolean, text, text, text, text, int)
to authenticated;

commit;
