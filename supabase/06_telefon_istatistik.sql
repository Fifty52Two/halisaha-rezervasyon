-- Mevcut veritabanı için güncelleme: telefon numarası zorunlu + yönetim istatistikleri.
-- 05_onay_dekont.sql'den SONRA, Supabase SQL Editor'de tek seferde çalıştırın. Tekrar çalıştırılabilir.
--
--   * Kayıt olurken girilen telefon (auth metadata "phone") profile yazılır.
--   * Telefonu olmayan üye rezervasyon isteği gönderemez (phone_required); profilinden ekler.
--   * admin_stats(from, to): seçilen dönemin özetleri, saat/gün dağılımı, son 12 ay, en çok kiralayanlar.

-- Yeni üye: ad ve telefon kayıt formundan gelir. Telefon biçimi uygulamada normalleştirilir;
-- burada tekrar kontrol edilir, uymazsa boş bırakılır (üye profilinden ekler).
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_name  text := left(regexp_replace(btrim(coalesce(new.raw_user_meta_data->>'name', '')), '\s+', ' ', 'g'), 60);
  v_phone text := nullif(btrim(coalesce(new.raw_user_meta_data->>'phone', '')), '');
begin
  if char_length(v_name) < 2 then
    v_name := 'Üye';
  end if;
  if v_phone is not null and v_phone !~ '^\+[1-9][0-9]{9,14}$' then
    v_phone := null;
  end if;
  insert into public.profiles (id, name, email, phone)
  values (new.id, v_name, new.email, v_phone)
  on conflict (id) do nothing;
  return new;
end;
$$;

-- Rezervasyon isteği: telefonu olmayan üye istek gönderemez.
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
  -- Yönetim ulaşabilsin diye telefon zorunlu (eski üyeler profilden ekler).
  if (select phone from public.profiles where id = v_uid) is null then raise exception 'phone_required'; end if;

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

-- Yönetim istatistikleri. "Kiralama" = onaylı ve iptal edilmemiş rezervasyon.
-- Doluluk: geçmiş saatlerde oynanan maç / mevcut saat programına göre açık olan saat sayısı
-- (rezervasyonsuz eski seanslar silindiği için kapasite seans tablosundan değil programdan hesaplanır).
create or replace function public.admin_stats(p_from date, p_to date)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_set   public.settings;
  v_month date;
  v_out   jsonb;
begin
  perform public.assert_admin();
  if p_from is null or p_to is null or p_from > p_to or p_to - p_from > 400 then
    raise exception 'invalid_input';
  end if;
  select * into v_set from public.settings where id = 1;
  v_month := date_trunc('month', p_to)::date;

  with b as (
    select b.id, b.user_id, b.status, b.approved_at, se.local_date, se.local_time, se.starts_at,
           (select count(*) from public.booking_players bp where bp.booking_id = b.id) as players
    from public.bookings b
    join public.sessions se on se.id = b.session_id
    where se.local_date between p_from and p_to
  ),
  ok as (select * from b where status = 'active' and approved_at is not null),
  cap as (
    select count(*)::int as n
    from generate_series(p_from, least(p_to, public.tr_today()), interval '1 day') g(d)
    cross join lateral generate_series(
      g.d::date + case when extract(isodow from g.d) in (6, 7) then v_set.weekend_start else v_set.weekday_start end,
      g.d::date + case when extract(isodow from g.d) in (6, 7) then v_set.weekend_end else v_set.weekday_end end
               - interval '1 hour',
      interval '1 hour') ts
    where (ts at time zone 'Europe/Istanbul') < now()
  )
  select jsonb_build_object(
    'bookings',           (select count(*) from ok),
    'played',             (select count(*) from ok where starts_at < now()),
    'players',            (select coalesce(sum(players), 0) from ok),
    'bookers',            (select count(distinct user_id) from ok),
    'cancelled_by_user',  (select count(*) from b where status = 'cancelled_by_user'),
    'rejected',           (select count(*) from b where status = 'cancelled_by_admin' and approved_at is null),
    'cancelled_by_admin', (select count(*) from b where status = 'cancelled_by_admin' and approved_at is not null),
    'with_receipt',       (select count(*) from ok join public.booking_receipts r on r.booking_id = ok.id
                            where ok.starts_at < now()),
    'capacity_past',      (select n from cap),
    'by_hour', (select coalesce(jsonb_agg(jsonb_build_object('h', h, 'n', n) order by h), '[]'::jsonb)
                from (select extract(hour from local_time)::int h, count(*)::int n from ok group by 1) x),
    'by_weekday', (select coalesce(jsonb_agg(jsonb_build_object('d', d, 'n', n) order by d), '[]'::jsonb)
                   from (select extract(isodow from local_date)::int d, count(*)::int n from ok group by 1) x),
    'heat', (select coalesce(jsonb_agg(jsonb_build_object('d', d, 'h', h, 'n', n)), '[]'::jsonb)
             from (select extract(isodow from local_date)::int d, extract(hour from local_time)::int h, count(*)::int n
                   from ok group by 1, 2) x),
    'top', (select coalesce(jsonb_agg(jsonb_build_object('name', name, 'n', n) order by n desc, name), '[]'::jsonb)
            from (select p.name, count(*)::int n from ok join public.profiles p on p.id = ok.user_id
                  group by p.id, p.name order by n desc, p.name limit 10) x),
    -- Son 12 ay (dönemin bittiği ay dahil), dönemden bağımsız.
    'by_month', (select jsonb_agg(jsonb_build_object('m', to_char(m, 'YYYY-MM'), 'n',
                   (select count(*) from public.bookings b2 join public.sessions s2 on s2.id = b2.session_id
                     where b2.status = 'active' and b2.approved_at is not null
                       and s2.local_date >= m and s2.local_date < (m + interval '1 month')::date)) order by m)
                 from generate_series(v_month - interval '11 months', v_month, interval '1 month') g(m))
  ) into v_out;
  return v_out;
end;
$$;

grant execute on function public.admin_stats(date, date) to authenticated;

-- Fonksiyonlar yeniden oluşturulmadığı için yetkiler korunur; yine de açıkça tekrar verilir.
revoke execute on function public.handle_new_user() from public, anon, authenticated;
grant execute on function public.book_session(uuid, text[]) to authenticated;
