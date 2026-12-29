-- 07_guvenlik.sql — 06'dan SONRA, tek seferde çalıştırın. Tekrar çalıştırılabilir.
-- (05 tek başına yeniden çalıştırılırsa 06 ve 07 de yeniden çalıştırılmalıdır.)

-- 1) İsim temizliği: kontrol / görünmez / yön değiştirme karakterleri atılır, boşluklar sadeleşir.
create or replace function public.clean_name(p text)
returns text language sql immutable set search_path = public as $$
  select btrim(regexp_replace(
           regexp_replace(coalesce(p, ''), '[\u200B-\u200F\u202A-\u202E\u2060-\u2069\uFEFF]', '', 'g'),
           '[\s\u0001-\u001F\u007F-\u009F]+', ' ', 'g'))
$$;

create or replace function public.normalize_players(p_others text[])
returns text[] language plpgsql stable security definer set search_path = public as $$
declare
  v_set   public.settings;
  v_name  text;
  v_out   text[] := '{}';
  v_total int;
begin
  -- Döngüden ÖNCE: dev diziyle veritabanını meşgul etme engeli.
  if cardinality(coalesce(p_others, '{}'::text[])) > 29 then raise exception 'too_many_players'; end if;
  select * into v_set from public.settings where id = 1;
  foreach v_name in array coalesce(p_others, '{}'::text[]) loop
    if octet_length(coalesce(v_name, '')) > 1000 then raise exception 'invalid_player_name'; end if;
    v_name := public.clean_name(v_name);
    if char_length(v_name) < 3 or char_length(v_name) > 80 or position(' ' in v_name) = 0 then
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

create or replace function public.update_my_name(p_name text)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_uid  uuid := auth.uid();
  v_name text := public.clean_name(left(p_name, 500));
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

create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_name  text := btrim(left(public.clean_name(left(new.raw_user_meta_data->>'name', 500)), 60));
  v_phone text := nullif(btrim(coalesce(new.raw_user_meta_data->>'phone', '')), '');
begin
  if char_length(v_name) < 2 then v_name := 'Üye'; end if;
  if v_phone is not null and v_phone !~ '^\+[1-9][0-9]{9,14}$' then v_phone := null; end if;
  insert into public.profiles (id, name, email, phone)
  values (new.id, v_name, new.email, v_phone)
  on conflict (id) do nothing;
  return new;
end;
$$;

-- 2) Telefon: arayüzde zorunlu; doğrudan RPC ile de silinemesin.
create or replace function public.update_my_phone(p_phone text)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_uid   uuid := auth.uid();
  v_phone text := nullif(btrim(coalesce(p_phone, '')), '');
begin
  if v_uid is null then raise exception 'not_authenticated'; end if;
  if v_phone is null or v_phone !~ '^\+[1-9][0-9]{9,14}$' then raise exception 'invalid_phone'; end if;
  update public.profiles set phone = v_phone where id = v_uid;
end;
$$;

-- 3) Rezervasyon: kötüye kullanım sınırları (admin hariç): aynı anda en fazla 3 bekleyen istek,
--    24 saatte en fazla 10 yeni istek. settings.max_active_bookings ayrıca geçerlidir.
create or replace function public.book_session(p_session_id uuid, p_others text[])
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_uid     uuid := auth.uid();
  v_me      public.profiles;
  v_set     public.settings;
  v_session public.sessions;
  v_others  text[];
  v_count   int;
  v_id      uuid;
begin
  if v_uid is null then raise exception 'not_authenticated'; end if;

  select * into v_me from public.profiles where id = v_uid for update;
  if not found then raise exception 'profile_not_found'; end if;
  if v_me.phone is null then raise exception 'phone_required'; end if;
  if position(' ' in v_me.name) = 0 then raise exception 'invalid_name'; end if;

  -- Ucuz kontroller seans kilidinden önce: hatalı istek kimseyi bekletmesin.
  v_others := public.normalize_players(p_others);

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

  if v_set.max_active_bookings > 0 then
    select count(*) into v_count
      from public.bookings b join public.sessions se on se.id = b.session_id
     where b.user_id = v_uid and b.status = 'active' and se.starts_at > now();
    if v_count >= v_set.max_active_bookings then raise exception 'active_limit_reached'; end if;
  end if;

  insert into public.bookings (session_id, user_id, approved_at)
  values (p_session_id, v_uid, case when v_set.auto_approve then now() end)
  returning id into v_id;

  perform public.write_players(v_id, v_uid, v_others);
  return v_id;
end;
$$;

-- 4) Web bildirimi: sadece gerçek tarayıcı push servisleri (SSRF engeli).
create or replace function public.valid_push_endpoint(p text)
returns boolean language sql immutable set search_path = public as $$
  select coalesce(char_length(p) <= 1000 and p ~
    '^https://(fcm\.googleapis\.com|([a-z0-9-]+\.)*push\.services\.mozilla\.com|([a-z0-9-]+\.)*notify\.windows\.com|([a-z0-9-]+\.)*push\.apple\.com)/',
    false)
$$;
delete from public.push_subscriptions where not public.valid_push_endpoint(endpoint);

create or replace function public.save_push_subscription(p_endpoint text, p_p256dh text, p_auth text)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_uid   uuid := auth.uid();
  v_count int;
begin
  if v_uid is null then raise exception 'not_authenticated'; end if;
  if not public.valid_push_endpoint(p_endpoint)
     or p_p256dh is null or p_p256dh !~ '^[A-Za-z0-9_=-]{20,200}$'
     or p_auth is null or p_auth !~ '^[A-Za-z0-9_=-]{8,100}$' then
    raise exception 'invalid_subscription';
  end if;
  perform 1 from public.profiles where id = v_uid for update;
  select count(*) into v_count from public.push_subscriptions where user_id = v_uid and endpoint <> p_endpoint;
  if v_count >= 10 then raise exception 'too_many_devices'; end if;
  insert into public.push_subscriptions as s (endpoint, user_id, p256dh, auth)
  values (p_endpoint, v_uid, p_p256dh, p_auth)
  on conflict (endpoint) do update set user_id = excluded.user_id, p256dh = excluded.p256dh,
                                       auth = excluded.auth, created_at = now()
    -- Başka hesaptaki kayıt ancak aynı tarayıcı (aynı anahtarlar) ise taşınır.
    where s.user_id = excluded.user_id or (s.p256dh = excluded.p256dh and s.auth = excluded.auth);
  if not found then raise exception 'invalid_subscription'; end if;
end;
$$;

-- 5) Dekont: kayıt ancak dosya gerçekten kovadaysa oluşur (RPC ile sahte dekont engeli).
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
  if p_mime is null or p_mime not in ('image/jpeg', 'image/png', 'image/webp', 'application/pdf')
     or p_size is null or p_size < 1 or p_size > 4194304 then
    raise exception 'invalid_receipt';
  end if;
  if not exists (select 1 from storage.objects o where o.bucket_id = 'receipts' and o.name = p_path
                   and coalesce(o.metadata->>'mimetype', p_mime) = p_mime) then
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

-- 6) Kritik admin işlemleri: son 12 saat içinde giriş yapılmış olmalı (MFA yerine telafi),
--    ve eşzamanlı yetki düşürmeyle sitede admin kalmaması engellenir.
create or replace function public.assert_recent_login()
returns void language plpgsql stable security definer set search_path = public as $$
declare
  v_last bigint;
begin
  select max((a->>'timestamp')::bigint) into v_last
    from jsonb_array_elements(coalesce(auth.jwt()->'amr', '[]'::jsonb)) a
   where jsonb_typeof(a) = 'object';
  if v_last is null or to_timestamp(v_last) < now() - interval '12 hours' then
    raise exception 'reauth_required';
  end if;
end;
$$;

create or replace function public.admin_set_admin(p_user_id uuid, p_is_admin boolean)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_admin uuid := public.assert_admin();
begin
  perform public.assert_recent_login();
  if p_is_admin is null then raise exception 'invalid_input'; end if;
  if p_user_id = v_admin and not p_is_admin then raise exception 'cannot_demote_self'; end if;
  perform pg_advisory_xact_lock(hashtext('admin_set_admin'));     -- admin değişikliklerini sıraya koy
  perform 1 from public.profiles where id = v_admin and is_admin; -- beklerken yetkim alınmış olabilir
  if not found then raise exception 'forbidden' using errcode = '42501'; end if;
  update public.profiles set is_admin = p_is_admin where id = p_user_id;
  if not found then raise exception 'member_not_found'; end if;
  perform public.admin_log('set_admin', p_user_id, jsonb_build_object('is_admin', p_is_admin));
end;
$$;

-- Dönüş: silinecek dekont dosyalarının yolları (sunucu, hesabı sildikten sonra Storage'dan da siler).
-- Admin hesabı önce yetkisi alınmadan silinemez.
drop function if exists public.admin_prepare_delete(uuid);
create function public.admin_prepare_delete(p_user_id uuid)
returns text[] language plpgsql security definer set search_path = public as $$
declare
  v_admin uuid := public.assert_admin();
  v_is_admin boolean;
begin
  perform public.assert_recent_login();
  if p_user_id = v_admin then raise exception 'cannot_delete_self'; end if;
  select is_admin into v_is_admin from public.profiles where id = p_user_id;
  if not found then raise exception 'member_not_found'; end if;
  if v_is_admin then raise exception 'demote_first'; end if;
  perform public.admin_log('delete_member', p_user_id, '{}'::jsonb);
  return coalesce((select array_agg(r.path) from public.booking_receipts r
                     join public.bookings b on b.id = r.booking_id where b.user_id = p_user_id), '{}');
end;
$$;

-- İki adımlı doğrulama siteden kaldırıldı. Kayıtlı doğrulama uygulaması kalırsa Supabase o hesapta
-- şifre değişikliğini reddeder ve sitede kapatacak yer de yoktur; bu yüzden kayıtlar silinir.
delete from auth.mfa_factors;

-- 7) Yetkiler. Yeni fonksiyon/tablo varsayılan olarak KAPALI; tam izin listesi yeniden verilir.
alter default privileges revoke execute on functions from public;
alter default privileges in schema public revoke execute on functions from anon, authenticated;
alter default privileges in schema public revoke all on tables    from anon, authenticated;
alter default privileges in schema public revoke all on sequences from anon, authenticated;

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
  public.admin_stats(date, date),
  public.get_lineup(uuid),
  public.save_lineup(uuid, jsonb)
to authenticated;
