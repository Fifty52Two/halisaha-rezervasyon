-- =====================================================================
-- GTÜ Halı Saha Rezervasyon — veritabanı şeması
--
-- Yeni ve boş bir Supabase projesinde, SQL Editor'de TEK SEFERDE çalıştırın.
-- Ardından 05_onay_dekont.sql'i çalıştırın (istek/onay, dekont, telefon, web bildirimi);
-- o dosya bu şemanın üstüne uygulanır ve aynı fonksiyonların güncel hâlini içerir.
--
-- Model: tek saha, 1 saatlik seanslar. Bir seansı tek bir kayıtlı kullanıcı
-- rezerve eder ve katılacak oyuncuların ad soyadını girer (kendisi dahil;
-- kendi adı profilinden gelir). Kullanım limiti yok; sadece ileri tarih sınırı
-- ve isteğe bağlı "kişi başı en fazla aktif rezervasyon" ayarı var.
--
-- Güvenlik modeli (OWASP A01 Broken Access Control):
--   * Tüm tablolarda RLS açık. anon ve authenticated rollerinin tablolara
--     doğrudan yazma yetkisi YOK; okuma yalnızca kendi profil satırı için var.
--   * Uygulama tüm okuma/yazma işlemlerini aşağıdaki fonksiyonlar (RPC)
--     üzerinden yapar. Her fonksiyon kimliği auth.uid()'den alır, istemciden
--     gelen kimlik/isim bilgisine asla güvenmez.
--   * Oyuncu isimleri yalnızca rezervasyon sahibine ve admine görünür (KVKK);
--     diğer kullanıcılar seansı sadece "dolu" olarak görür.
--   * Admin fonksiyonları assert_admin() ile yetki kontrolü yapar ve her işlemi
--     admin_audit_log tablosuna yazar (OWASP A09).
--   * Seans başına tek aktif rezervasyon hem satır kilidiyle (FOR UPDATE) hem
--     benzersiz indeksle garanti edilir; aynı anda basan iki kişi aynı saati
--     alamaz (OWASP A04).
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Tablolar
-- ---------------------------------------------------------------------

-- İsim "Ad Soyad" biçimindedir; rezervasyonda oyuncu listesinin ilk satırına girer.
create table public.profiles (
  id              uuid primary key references auth.users(id) on delete cascade,
  name            text not null check (char_length(name) between 2 and 60),
  email           text not null,
  is_admin        boolean not null default false,
  name_changed_at timestamptz,
  created_at      timestamptz not null default now()
);

-- Tek satırlık ayar tablosu. Saatler Türkiye saatidir; seanslar 1 saattir.
-- Bitiş saati hariçtir: 17:00–23:00 → 17, 18, 19, 20, 21, 22 seansları.
create table public.settings (
  id                  int primary key default 1 check (id = 1),
  weekday_start       time not null default '17:00',
  weekday_end         time not null default '23:00',
  weekend_start       time not null default '10:00',
  weekend_end         time not null default '22:00',
  booking_window_days int  not null default 7  check (booking_window_days between 1 and 28),
  min_players         int  not null default 10 check (min_players between 1 and 30),
  max_players         int  not null default 14 check (max_players between 1 and 30),
  min_cancel_hours    int  not null default 2  check (min_cancel_hours between 0 and 72),
  -- Kişi başı aynı anda en fazla kaç ileri tarihli rezervasyon. 0 = sınırsız.
  max_active_bookings int  not null default 0  check (max_active_bookings between 0 and 20),
  check (weekday_start < weekday_end and weekend_start < weekend_end),
  check (min_players <= max_players)
);
insert into public.settings default values;

create table public.sessions (
  id         uuid primary key default gen_random_uuid(),
  starts_at  timestamptz not null unique,
  local_date date not null,   -- Türkiye tarihi
  local_time time not null,   -- Türkiye saati (başlangıç)
  created_at timestamptz not null default now()
);
create index sessions_local_date_idx on public.sessions (local_date);

-- Kapalı seanslar (bakım, etkinlik vb.).
create table public.closures (
  session_id uuid primary key references public.sessions(id) on delete cascade,
  reason     text not null check (char_length(reason) between 2 and 200),
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

create type public.booking_status as enum ('active', 'cancelled_by_user', 'cancelled_by_admin');

-- Rezervasyonlar silinmez; iptal edildiğinde durumu değişir (geçmiş için).
create table public.bookings (
  id            uuid primary key default gen_random_uuid(),
  session_id    uuid not null references public.sessions(id) on delete restrict,
  user_id       uuid not null references public.profiles(id) on delete cascade,
  status        public.booking_status not null default 'active',
  cancel_reason text check (cancel_reason is null or char_length(cancel_reason) <= 200),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  cancelled_at  timestamptz
);
-- Saha tek: bir seansta en fazla bir aktif rezervasyon.
create unique index bookings_one_active_per_session on public.bookings (session_id) where status = 'active';
create index bookings_user_status_idx on public.bookings (user_id, status);

-- Oyuncu listesi. 1. sıra rezervasyonu yapan kişidir (is_booker).
create table public.booking_players (
  booking_id uuid not null references public.bookings(id) on delete cascade,
  seat       int  not null check (seat between 1 and 30),
  full_name  text not null check (char_length(full_name) between 2 and 80),
  is_booker  boolean not null default false,
  primary key (booking_id, seat)
);

create table public.feedback (
  id         bigint generated always as identity primary key,
  user_id    uuid references public.profiles(id) on delete set null,
  message    text not null check (char_length(message) between 1 and 2000),
  created_at timestamptz not null default now()
);
create index feedback_user_time_idx on public.feedback (user_id, created_at);

create table public.admin_audit_log (
  id          bigint generated always as identity primary key,
  admin_id    uuid references public.profiles(id) on delete set null,
  action      text not null,
  target_user uuid,
  details     jsonb not null default '{}'::jsonb,
  created_at  timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- 2. RLS ve tablo yetkileri (varsayılan: hepsi kapalı)
-- ---------------------------------------------------------------------

alter table public.profiles        enable row level security;
alter table public.settings        enable row level security;
alter table public.sessions        enable row level security;
alter table public.closures        enable row level security;
alter table public.bookings        enable row level security;
alter table public.booking_players enable row level security;
alter table public.feedback        enable row level security;
alter table public.admin_audit_log enable row level security;

revoke all on all tables    in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;

-- Kullanıcı yalnızca kendi profil satırını okuyabilir (menü, admin kontrolü).
grant select on public.profiles to authenticated;
create policy profiles_select_own on public.profiles
  for select to authenticated using (auth.uid() = id);

-- ---------------------------------------------------------------------
-- 3. Yardımcı fonksiyonlar (dışarıya kapalı)
-- ---------------------------------------------------------------------

create or replace function public.tr_today()
returns date language sql stable set search_path = public as $$
  select (now() at time zone 'Europe/Istanbul')::date
$$;

create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select p.is_admin from public.profiles p where p.id = auth.uid()), false)
$$;

create or replace function public.assert_admin()
returns uuid language plpgsql stable security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null or not public.is_admin() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  return v_uid;
end;
$$;

create or replace function public.admin_log(p_action text, p_target uuid, p_details jsonb)
returns void language sql security definer set search_path = public as $$
  insert into public.admin_audit_log (admin_id, action, target_user, details)
  values (auth.uid(), p_action, p_target, coalesce(p_details, '{}'::jsonb));
$$;

-- Oyuncu listesini doğrular ve normalleştirir: boşlukları sadeleştirir, her ismin
-- 2–80 karakter ve en az iki kelime (ad + soyad) olmasını, toplam sayının
-- (rezervasyonu yapan dahil) ayarlardaki aralıkta olmasını kontrol eder.
create or replace function public.normalize_players(p_others text[])
returns text[] language plpgsql stable security definer set search_path = public as $$
declare
  v_set   public.settings;
  v_name  text;
  v_out   text[] := '{}';
  v_total int;
begin
  select * into v_set from public.settings where id = 1;
  foreach v_name in array coalesce(p_others, '{}'::text[]) loop
    v_name := regexp_replace(btrim(coalesce(v_name, '')), '\s+', ' ', 'g');
    if char_length(v_name) < 2 or char_length(v_name) > 80 or position(' ' in v_name) = 0 then
      raise exception 'invalid_player_name';
    end if;
    v_out := v_out || v_name;
  end loop;
  v_total := 1 + coalesce(array_length(v_out, 1), 0);
  if v_total < v_set.min_players then raise exception 'too_few_players'; end if;
  if v_total > v_set.max_players then raise exception 'too_many_players'; end if;
  return v_out;
end;
$$;

-- Oyuncu listesini yazar: 1. sıra rezervasyon sahibinin güncel profil adı.
create or replace function public.write_players(p_booking_id uuid, p_owner uuid, p_others text[])
returns void language plpgsql security definer set search_path = public as $$
declare
  v_name text;
  i      int := 1;
begin
  delete from public.booking_players where booking_id = p_booking_id;
  select p.name into v_name from public.profiles p where p.id = p_owner;
  insert into public.booking_players (booking_id, seat, full_name, is_booker)
  values (p_booking_id, 1, v_name, true);
  foreach v_name in array coalesce(p_others, '{}'::text[]) loop
    i := i + 1;
    insert into public.booking_players (booking_id, seat, full_name, is_booker)
    values (p_booking_id, i, v_name, false);
  end loop;
end;
$$;

-- ---------------------------------------------------------------------
-- 4. Auth tetikleyicileri
-- ---------------------------------------------------------------------

create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_name text := left(regexp_replace(btrim(coalesce(new.raw_user_meta_data->>'name', '')), '\s+', ' ', 'g'), 60);
begin
  if char_length(v_name) < 2 then
    v_name := 'Üye';
  end if;
  insert into public.profiles (id, name, email)
  values (new.id, v_name, new.email)
  on conflict (id) do nothing;
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

create or replace function public.handle_user_email_change()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  update public.profiles set email = new.email where id = new.id;
  return new;
end;
$$;

create trigger on_auth_user_email_changed
  after update of email on auth.users
  for each row when (old.email is distinct from new.email)
  execute function public.handle_user_email_change();

-- ---------------------------------------------------------------------
-- 5. Seans üretimi (pg_cron her gece çalıştırır, ayar değişince de çağrılır)
-- ---------------------------------------------------------------------

create or replace function public.generate_sessions()
returns void language plpgsql security definer set search_path = public as $$
declare
  v_set   public.settings;
  v_today date := public.tr_today();
begin
  select * into v_set from public.settings where id = 1;

  -- Bugünden itibaren (rezervasyon penceresi + 1 hafta) gün için eksik seansları ekle.
  insert into public.sessions (starts_at, local_date, local_time)
  select ts at time zone 'Europe/Istanbul', ts::date, ts::time
  from generate_series(0, v_set.booking_window_days + 7) as g(n)
  cross join lateral (select v_today + g.n as d) dd
  cross join lateral generate_series(
    dd.d + case when extract(isodow from dd.d) in (6, 7) then v_set.weekend_start else v_set.weekday_start end,
    dd.d + case when extract(isodow from dd.d) in (6, 7) then v_set.weekend_end   else v_set.weekday_end   end
         - interval '1 hour',
    interval '1 hour'
  ) as ts
  on conflict (starts_at) do nothing;

  -- Saatler değiştiyse: yeni programa uymayan, hiç rezervasyonu olmayan gelecek seansları sil.
  delete from public.sessions se
  where se.starts_at > now()
    and not exists (select 1 from public.bookings b where b.session_id = se.id)
    and not (
      se.local_time >= case when extract(isodow from se.local_date) in (6, 7) then v_set.weekend_start else v_set.weekday_start end
      and se.local_time <= case when extract(isodow from se.local_date) in (6, 7) then v_set.weekend_end else v_set.weekday_end end
                           - interval '1 hour'
    );

  -- 30 günden eski, hiç rezervasyonu olmamış seansları temizle.
  delete from public.sessions se
  where se.starts_at < now() - interval '30 days'
    and not exists (select 1 from public.bookings b where b.session_id = se.id);
end;
$$;

-- ---------------------------------------------------------------------
-- 6. Üye fonksiyonları
-- ---------------------------------------------------------------------

-- Haftanın seansları. Başkasının rezervasyonu sadece "dolu" olarak döner; isim dönmez.
create or replace function public.get_week(p_week_start date)
returns table (
  session_id     uuid,
  local_date     date,
  local_time     time,
  starts_at      timestamptz,
  is_booked      boolean,
  is_closed      boolean,
  closure_reason text,
  my_booking_id  uuid,
  my_player_count int,
  opens_on       date
)
language sql stable security definer set search_path = public as $$
  select se.id, se.local_date, se.local_time, se.starts_at,
         exists (select 1 from public.bookings b where b.session_id = se.id and b.status = 'active'),
         c.session_id is not null,
         c.reason,
         mb.id,
         (select count(*)::int from public.booking_players bp where bp.booking_id = mb.id),
         se.local_date - st.booking_window_days
  from public.settings st
  join public.sessions se on se.local_date between p_week_start and p_week_start + 6
  left join public.closures c on c.session_id = se.id
  left join public.bookings mb
         on mb.session_id = se.id and mb.user_id = auth.uid() and mb.status = 'active'
  where st.id = 1 and auth.uid() is not null
  order by se.starts_at
$$;

create or replace function public.get_my_bookings()
returns table (
  booking_id    uuid,
  starts_at     timestamptz,
  local_date    date,
  local_time    time,
  status        text,
  cancel_reason text,
  player_count  int
)
language sql stable security definer set search_path = public as $$
  select b.id, se.starts_at, se.local_date, se.local_time, b.status::text, b.cancel_reason,
         (select count(*)::int from public.booking_players bp where bp.booking_id = b.id)
  from public.bookings b
  join public.sessions se on se.id = b.session_id
  where b.user_id = auth.uid()
  order by se.starts_at desc
  limit 100
$$;

-- Oyuncu listesi: yalnızca rezervasyonun sahibi görebilir.
create or replace function public.get_booking_players(p_booking_id uuid)
returns table (seat int, full_name text, is_booker boolean)
language sql stable security definer set search_path = public as $$
  select bp.seat, bp.full_name, bp.is_booker
  from public.booking_players bp
  join public.bookings b on b.id = bp.booking_id
  where bp.booking_id = p_booking_id and b.user_id = auth.uid()
  order by bp.seat
$$;

create or replace function public.get_settings()
returns public.settings
language sql stable security definer set search_path = public as $$
  select * from public.settings where id = 1 and auth.uid() is not null
$$;

-- Seansı rezerve eder. p_others: rezervasyonu yapan HARİÇ oyuncuların ad soyadı.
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

  -- Kilit sırası: kullanıcı → ayarlar → seans. Aynı kullanıcının eşzamanlı istekleri
  -- (aktif rezervasyon limiti) ve aynı seansa eşzamanlı istekler sırayla işlenir.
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

  insert into public.bookings (session_id, user_id)
  values (p_session_id, v_uid)
  returning id into v_id;

  perform public.write_players(v_id, v_uid, v_others);
  return v_id;
end;
$$;

-- Oyuncu listesini günceller (seans başlayana kadar). 1. sıra her zaman sahibidir.
create or replace function public.update_booking_players(p_booking_id uuid, p_others text[])
returns void language plpgsql security definer set search_path = public as $$
declare
  v_uid    uuid := auth.uid();
  v_starts timestamptz;
  v_others text[];
begin
  if v_uid is null then raise exception 'not_authenticated'; end if;

  select se.starts_at into v_starts
    from public.bookings b join public.sessions se on se.id = b.session_id
   where b.id = p_booking_id and b.user_id = v_uid and b.status = 'active'
   for update of b;
  if not found then raise exception 'booking_not_found'; end if;
  if v_starts <= now() then raise exception 'session_started'; end if;

  v_others := public.normalize_players(p_others);
  perform public.write_players(p_booking_id, v_uid, v_others);
  update public.bookings set updated_at = now() where id = p_booking_id;
end;
$$;

create or replace function public.cancel_booking(p_booking_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_uid    uuid := auth.uid();
  v_starts timestamptz;
  v_hours  int;
begin
  if v_uid is null then raise exception 'not_authenticated'; end if;

  select se.starts_at into v_starts
    from public.bookings b join public.sessions se on se.id = b.session_id
   where b.id = p_booking_id and b.user_id = v_uid and b.status = 'active'
   for update of b;
  if not found then raise exception 'booking_not_found'; end if;

  select s.min_cancel_hours into v_hours from public.settings s where s.id = 1;
  if v_starts <= now() then raise exception 'session_started'; end if;
  if v_starts - now() < make_interval(hours => v_hours) then raise exception 'cancel_too_late'; end if;

  update public.bookings
     set status = 'cancelled_by_user', cancelled_at = now()
   where id = p_booking_id;
end;
$$;

-- İsim "Ad Soyad" biçiminde olmalı; 30 günde bir değiştirilebilir.
create or replace function public.update_my_name(p_name text)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_uid  uuid := auth.uid();
  v_name text := regexp_replace(btrim(coalesce(p_name, '')), '\s+', ' ', 'g');
  v_last timestamptz;
begin
  if v_uid is null then raise exception 'not_authenticated'; end if;
  if char_length(v_name) < 3 or char_length(v_name) > 60 or position(' ' in v_name) = 0 then
    raise exception 'invalid_name';
  end if;
  select name_changed_at into v_last from public.profiles where id = v_uid for update;
  if v_last is not null and v_last > now() - interval '30 days' then
    raise exception 'name_change_too_soon';
  end if;
  update public.profiles set name = v_name, name_changed_at = now() where id = v_uid;
end;
$$;

-- Geri bildirim: saatte en fazla 3 mesaj (kötüye kullanım ve e-posta kotası koruması).
create or replace function public.submit_feedback(p_message text)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_uid    uuid := auth.uid();
  v_msg    text := trim(p_message);
  v_recent int;
begin
  if v_uid is null then raise exception 'not_authenticated'; end if;
  if v_msg is null or char_length(v_msg) = 0 or char_length(v_msg) > 2000 then
    raise exception 'invalid_message';
  end if;
  perform 1 from public.profiles where id = v_uid for update;
  select count(*) into v_recent
    from public.feedback where user_id = v_uid and created_at > now() - interval '1 hour';
  if v_recent >= 3 then raise exception 'rate_limited'; end if;
  insert into public.feedback (user_id, message) values (v_uid, v_msg);
end;
$$;

-- ---------------------------------------------------------------------
-- 7. Admin fonksiyonları (hepsi assert_admin() ile korunur ve loglanır)
-- ---------------------------------------------------------------------

create or replace function public.admin_overview()
returns table (member_count int, today_bookings int, week_bookings int, upcoming_bookings int)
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
      where b.status = 'active' and se.local_date = v_today),
    (select count(*)::int from public.bookings b join public.sessions se on se.id = b.session_id
      where b.status = 'active' and se.local_date between v_week and v_week + 6),
    (select count(*)::int from public.bookings b join public.sessions se on se.id = b.session_id
      where b.status = 'active' and se.starts_at > now());
end;
$$;

create or replace function public.admin_list_members(p_query text)
returns table (
  id              uuid,
  name            text,
  email           text,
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
    -- LIKE joker karakterlerini kaçışla; arama metni desen olarak yorumlanmasın.
    v_like := '%' || replace(replace(replace(left(v_q, 100), '\', '\\'), '%', '\%'), '_', '\_') || '%';
  end if;

  return query
  select p.id, p.name, p.email, p.is_admin, p.created_at,
         (select count(*)::int from public.bookings b join public.sessions se on se.id = b.session_id
           where b.user_id = p.id and b.status = 'active' and se.starts_at > now()),
         (select count(*)::int from public.bookings b where b.user_id = p.id and b.status = 'active')
  from public.profiles p
  where v_like is null or p.name ilike v_like or p.email ilike v_like
  order by p.name
  limit 200;
end;
$$;

create or replace function public.admin_get_member(p_user_id uuid)
returns table (id uuid, name text, email text, is_admin boolean)
language plpgsql stable security definer set search_path = public as $$
#variable_conflict use_column
begin
  perform public.assert_admin();
  return query select p.id, p.name, p.email, p.is_admin from public.profiles p where p.id = p_user_id;
end;
$$;

-- Üyenin son rezervasyonları (admin üye panelinde).
create or replace function public.admin_member_bookings(p_user_id uuid)
returns table (
  booking_id    uuid,
  starts_at     timestamptz,
  local_date    date,
  local_time    time,
  status        text,
  cancel_reason text,
  player_count  int
)
language plpgsql stable security definer set search_path = public as $$
#variable_conflict use_column
begin
  perform public.assert_admin();
  return query
  select b.id, se.starts_at, se.local_date, se.local_time, b.status::text, b.cancel_reason,
         (select count(*)::int from public.booking_players bp where bp.booking_id = b.id)
  from public.bookings b
  join public.sessions se on se.id = b.session_id
  where b.user_id = p_user_id
  order by se.starts_at desc
  limit 30;
end;
$$;

create or replace function public.admin_set_admin(p_user_id uuid, p_is_admin boolean)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_admin uuid := public.assert_admin();
begin
  if p_user_id = v_admin and not p_is_admin then raise exception 'cannot_demote_self'; end if;
  update public.profiles set is_admin = p_is_admin where id = p_user_id;
  if not found then raise exception 'member_not_found'; end if;
  perform public.admin_log('set_admin', p_user_id, jsonb_build_object('is_admin', p_is_admin));
end;
$$;

-- Silme işleminin kendisi sunucuda (secret key ile auth kullanıcısını siler).
-- Bu fonksiyon yetkiyi doğrular, kendini silmeyi engeller ve işlemi loglar.
create or replace function public.admin_prepare_delete(p_user_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_admin uuid := public.assert_admin();
  v_email text;
begin
  if p_user_id = v_admin then raise exception 'cannot_delete_self'; end if;
  select email into v_email from public.profiles where id = p_user_id;
  if not found then raise exception 'member_not_found'; end if;
  perform public.admin_log('delete_member', p_user_id, jsonb_build_object('email', v_email));
end;
$$;

-- Günün seansları: kapalı mı, rezervasyon var mı, kimin, kaç oyuncu.
create or replace function public.admin_day(p_date date)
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
  player_count   int
)
language plpgsql stable security definer set search_path = public as $$
#variable_conflict use_column
begin
  perform public.assert_admin();
  return query
  select se.id, se.local_time, se.starts_at,
         c.session_id is not null, c.reason,
         b.id, p.id, p.name, p.email,
         (select count(*)::int from public.booking_players bp where bp.booking_id = b.id)
  from public.sessions se
  left join public.closures c on c.session_id = se.id
  left join public.bookings b on b.session_id = se.id and b.status = 'active'
  left join public.profiles p on p.id = b.user_id
  where se.local_date = p_date
  order by se.starts_at;
end;
$$;

create or replace function public.admin_booking_players(p_booking_id uuid)
returns table (seat int, full_name text, is_booker boolean)
language plpgsql stable security definer set search_path = public as $$
#variable_conflict use_column
begin
  perform public.assert_admin();
  return query
  select bp.seat, bp.full_name, bp.is_booker
  from public.booking_players bp
  where bp.booking_id = p_booking_id
  order by bp.seat;
end;
$$;

-- Seansı kapatır; varsa rezervasyonu iptal edip bildirim e-postası için döndürür.
create or replace function public.admin_close(p_session_id uuid, p_reason text)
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
  v_admin  uuid := public.assert_admin();
  v_reason text := trim(p_reason);
  v_ids    uuid[];
begin
  if v_reason is null or char_length(v_reason) < 2 or char_length(v_reason) > 200 then
    raise exception 'invalid_reason';
  end if;

  perform 1 from public.sessions where id = p_session_id for update;
  if not found then raise exception 'session_not_found'; end if;

  insert into public.closures (session_id, reason, created_by)
  values (p_session_id, v_reason, v_admin)
  on conflict (session_id)
  do update set reason = excluded.reason, created_by = excluded.created_by, created_at = now();

  with cancelled as (
    update public.bookings b
       set status = 'cancelled_by_admin', cancel_reason = v_reason, cancelled_at = now()
     where b.session_id = p_session_id and b.status = 'active'
    returning b.id
  )
  select array_agg(c.id) into v_ids from cancelled c;

  perform public.admin_log('close', null, jsonb_build_object(
    'session_id', p_session_id, 'reason', v_reason,
    'cancelled', coalesce(array_length(v_ids, 1), 0)));

  return query
  select b.id, b.user_id, p.email, p.name, se.local_date, se.local_time
  from public.bookings b
  join public.profiles p on p.id = b.user_id
  join public.sessions se on se.id = b.session_id
  where b.id = any(coalesce(v_ids, '{}'::uuid[]));
end;
$$;

create or replace function public.admin_close_day(p_date date, p_reason text)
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
  v_sid uuid;
begin
  perform public.assert_admin();
  for v_sid in
    select se.id from public.sessions se
    where se.local_date = p_date and se.starts_at > now()
    order by se.starts_at
  loop
    return query select * from public.admin_close(v_sid, p_reason);
  end loop;
end;
$$;

create or replace function public.admin_reopen(p_session_id uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform public.assert_admin();
  delete from public.closures where session_id = p_session_id;
  perform public.admin_log('reopen', null, jsonb_build_object('session_id', p_session_id));
end;
$$;

create or replace function public.admin_cancel_booking(p_booking_id uuid, p_reason text)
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
   where id = p_booking_id and status = 'active';
  if not found then raise exception 'booking_not_found'; end if;

  perform public.admin_log('cancel_booking', null,
    jsonb_build_object('booking_id', p_booking_id, 'reason', v_reason));

  return query
  select b.id, b.user_id, p.email, p.name, se.local_date, se.local_time
  from public.bookings b
  join public.profiles p on p.id = b.user_id
  join public.sessions se on se.id = b.session_id
  where b.id = p_booking_id;
end;
$$;

-- Ayarları günceller. Oyuncu aralığı değişse bile mevcut rezervasyonlar geçerli kalır;
-- yeni aralık sadece yeni rezervasyonlara ve listesi güncellenen rezervasyonlara uygulanır.
create or replace function public.admin_update_settings(
  p_weekday_start       time,
  p_weekday_end         time,
  p_weekend_start       time,
  p_weekend_end         time,
  p_booking_window_days int,
  p_min_players         int,
  p_max_players         int,
  p_min_cancel_hours    int,
  p_max_active_bookings int
)
returns void language plpgsql security definer set search_path = public as $$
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
    max_active_bookings = p_max_active_bookings
  where id = 1;

  perform public.admin_log('update_settings', null, jsonb_build_object(
    'weekday', p_weekday_start::text || '-' || p_weekday_end::text,
    'weekend', p_weekend_start::text || '-' || p_weekend_end::text,
    'booking_window_days', p_booking_window_days,
    'players', p_min_players::text || '-' || p_max_players::text,
    'min_cancel_hours', p_min_cancel_hours,
    'max_active_bookings', p_max_active_bookings));

  perform public.generate_sessions();
end;
$$;

-- ---------------------------------------------------------------------
-- 7b. Diziliş
-- ---------------------------------------------------------------------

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

-- ---------------------------------------------------------------------
-- 8. Fonksiyon yetkileri: önce hepsi kapatılır, sonra sadece gerekenler açılır.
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
  public.submit_feedback(text),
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
  public.admin_update_settings(time, time, time, time, int, int, int, int, int),
  public.get_lineup(uuid),
  public.save_lineup(uuid, jsonb)
to authenticated;
