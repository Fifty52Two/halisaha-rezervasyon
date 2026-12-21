# Yayına alma: alan adı + Vercel

Bu rehber siteyi kendi alan adınla (ör. `gtuhalisaha.com`) Vercel'de yayınlamak içindir.
Sıra önemli: önce veritabanı, sonra kod.

## 1. Veritabanı güncellemesi (Supabase)

1. Supabase → SQL Editor'de `supabase/05_onay_dekont.sql` dosyasının tamamını yapıştırıp **tek seferde** çalıştır.
   - Mevcut rezervasyonlar "onaylı" sayılır; yeni istekler admin onayı bekler (Ayarlar → Otomatik onay ile değiştirilebilir).
   - Dekontlar için özel (public olmayan) `receipts` Storage kovası oluşturulur.
2. Kontrol: Storage → `receipts` kovası görünmeli ve **Public: kapalı** olmalı.

## 2. Anahtarları üret

```bash
npx web-push generate-vapid-keys   # NEXT_PUBLIC_VAPID_PUBLIC_KEY ve VAPID_PRIVATE_KEY
```

## 3. Vercel projesi

1. Kodu GitHub'a gönder (`main` korumalı; PR ile).
2. vercel.com → **Add New → Project** → GitHub deposunu seç → Framework: Next.js (otomatik).
3. **Settings → Environment Variables** (Production + Preview) — `.env.example`'daki hepsi:
   - `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SERVICE_ROLE_KEY`
   - `RESEND_API_KEY`, `MAIL_FROM`, `FEEDBACK_RECIPIENTS`
   - `NEXT_PUBLIC_APP_URL` = `https://alanadin.com` (sonunda `/` yok)
   - `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` (`mailto:...`)
4. Deploy. `vercel.json` sunucu bölgesini Dublin (`dub1`, Supabase eu-west-1 ile aynı yer) yapar; Supabase projen başka bölgedeyse `regions` satırını ona göre değiştir.

## 4. Alan adı

1. Alan adını satın al (Vercel → **Domains → Buy**, ya da Natro/İsimtescil/Cloudflare/Namecheap gibi bir kayıt firmasından).
2. Vercel → Project → **Settings → Domains → Add** → `alanadin.com` ve `www.alanadin.com`.
3. Alan adını başka firmadan aldıysan, Vercel'in gösterdiği DNS kayıtlarını o firmanın paneline gir:
   - `alanadin.com` → **A** kaydı `76.76.21.21`
   - `www` → **CNAME** `cname.vercel-dns.com`
   (Vercel ekranda farklı değer gösterirse onu kullan.) SSL sertifikası otomatik gelir.
4. `NEXT_PUBLIC_APP_URL`'i yeni adrese güncelleyip yeniden deploy et.

## 5. Supabase ve e-posta ayarları

- Supabase → **Authentication → URL Configuration**:
  - Site URL: `https://alanadin.com`
  - Redirect URLs: `https://alanadin.com/**` (Vercel önizlemeleri için ayrıca `https://*-<takim>.vercel.app/**`)
- Resend → **Domains** → alan adını ekle, verdiği DNS (SPF/DKIM) kayıtlarını gir; `MAIL_FROM`'u
  `GTU Halısaha <noreply@alanadin.com>` yap. Doğrulanmamış alan adından e-posta gitmez.

## 6. Yayından sonra kontrol

- Üye hesabıyla bir saate istek gönder → admin hesabında Yönetim → **İstekler**'de görünmeli.
- Admin: İstekler sekmesinde **Bildirimleri aç** → yeni istekte telefona/bilgisayara bildirim gelmeli.
  iPhone'da önce Safari → Paylaş → **Ana Ekrana Ekle**, siteyi oradan açıp bildirimi aç.
- Onayla → üyeye e-posta gitmeli, takvimde "Saha senin" görünmeli.
- Rezervasyonlarım → **Dekont yükle** (JPG/PNG/WEBP/PDF, en çok 4 MB) → admin **Dekontlar**'da **Dekontu gör**.
  Dosyalar Supabase Storage'daki özel `receipts` kovasında durur; ayrı sunucu gerekmez.
