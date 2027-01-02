# GTU Halısaha — Saha Rezervasyon

GTÜ halı sahası için seans rezervasyon uygulaması. Mobil öncelikli, Türkçe arayüz. Havuz rezervasyon uygulamasının kardeş projesidir; aynı altyapı, güvenlik tasarımı ve çalışma akışı.

## Ne yapıyor?

- Tek saha, 1 saatlik seanslar: hafta içi 17:00–23:00, hafta sonu 10:00–22:00 (admin değiştirebilir).
- Bir seansı tek bir kişi rezerve eder; saha o saat onun grubunundur. Rezervasyon anında kesinleşir.
- Rezervasyonu yapan kişi katılacak oyuncuların ad soyadını girer. İlk satır kendisidir (adı profilinden gelir). Oyuncu sayısı sen dahil 10–14 (admin değiştirebilir). Liste WhatsApp'tan yapıştırılabilir ve seans başlayana kadar düzenlenebilir.
- Oyuncu isimlerini sadece rezervasyonu yapan kişi ve admin görür; diğer kullanıcılar seansı "dolu" olarak görür.
- **Diziliş:** Rezervasyon sahibi (kaptan) oyuncuları Yelekliler / Yeleksizler olarak iki takıma böler, takım boyutuna uygun formasyonu (ör. 2-3-1) seçer ve sahaya dizer. Diziliş gerçek 3B bir langırt masasında gösterilir (three.js): formasyon satırları çubuklara dönüşür, iki takımın çubukları gerçek langırttaki gibi iç içe geçer. Rastgele dağıtma ve WhatsApp grubuna yapıştırılacak metin olarak kopyalama var.
- **Önce dekont** (Ayarlar'dan açılır): üye saati ve oyuncuları seçer, IBAN ve hazır havale açıklamasını görür, dekontu yükler; istek ve dekont birlikte yönetime gider. Ödeme yapılırken saat kısa süre başkasına kapanır.
- Dekont dosyaları maçtan 30 gün sonra kendiliğinden silinir; yönetim öncesinde indirebilir.
- Kullanım limiti yok; rezervasyon belirli bir gün önceden açılır (başlangıçta 7). Admin isterse kişi başı aktif rezervasyon sınırı koyabilir.
- Admin bir seansı ya da bütün bir günü kapatabilir veya tek bir rezervasyonu iptal edebilir; rezervasyon sahibine sebebiyle e-posta gider.
- Kayıt herhangi bir e-posta adresiyle yapılır; e-posta kodla doğrulanır.
- Geri bildirim formu (yönetime e-posta).

## Teknolojiler

Next.js 15 (App Router) · React 19 · TypeScript · Tailwind CSS · Supabase (Auth, Postgres, pg_cron) · Brevo · Vercel

## Yerelde çalıştırma

```bash
npm install
cp .env.example .env.local   # değerleri doldurun
npm run dev                  # http://localhost:3000
```

Diğer komutlar: `npm run build`, `npm run lint`, `npm run typecheck`.

## Veritabanı kurulumu

Yeni bir Supabase projesinde, SQL Editor'de sırayla:

1. `supabase/01_schema.sql` — tablolar, güvenlik kuralları ve fonksiyonlar.
2. Database → Extensions'tan `pg_cron`'u etkinleştirin, sonra `supabase/02_cron.sql`.
3. Siteye kayıt olup e-postanızı doğrulayın, sonra `supabase/03_first_admin.sql` (kendi e-postanızla).

4. Sırayla `05_onay_dekont.sql`, `06_telefon_istatistik.sql`, `07_guvenlik.sql`, `08_once_dekont.sql`, `09_dekont_saklama.sql`. (`04_lineup.sql` yeni kurulumda gerekmez, `01_schema.sql` içinde vardır.)

Bu dosyaların sırası önemlidir: `05` tek başına yeniden çalıştırılırsa `06`, `07`, `08` ve `09` da ardından yeniden çalıştırılmalıdır, yoksa sonraki düzeltmeler geri alınır.

## Ortam değişkenleri

| Değişken | Açıklama |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase proje adresi |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Supabase publishable key (`sb_publishable_…`) |
| `SUPABASE_SERVICE_ROLE_KEY` | Supabase secret key (`sb_secret_…`); yalnızca sunucuda kullanılır (üye silme, bildirim, dekont dosyaları). Vercel'de **Secret** olarak saklanır. |
| `BREVO_API_KEY` | Brevo API anahtarı, `xkeysib-` ile başlar (Secret) |
| `MAIL_FROM` | Gönderen, ör. `GTU Halısaha <noreply@alanadi.com>`; alan adı Brevo'da doğrulanmış olmalı |
| `FEEDBACK_RECIPIENTS` | Geri bildirimlerin gideceği adresler, virgülle ayrılmış |
| `NEXT_PUBLIC_APP_URL` | Canlı adres (şifre sıfırlama bağlantıları için) |

`BREVO_API_KEY` veya `MAIL_FROM` tanımlı değilse e-postalar gönderilmez, sadece sunucu loguna yazılır (yerel geliştirme için).

## Proje yapısı

```text
supabase/              Veritabanı şeması, zamanlanmış iş, ilk admin
src/
  app/(auth)/          Giriş, kayıt, e-posta doğrulama, şifre sıfırlama
  app/(app)/           Takvim, rezervasyonlarım, profil, yönetim
  components/          Arayüz bileşenleri (calendar/, admin/)
  lib/data/            Veritabanı fonksiyonlarını çağıran tek katman
  lib/actions/         Server action'lar (doğrulama → veri katmanı → sonuç)
  lib/email/           E-posta gönderimi ve şablonları
  middleware.ts        Oturum, içerik güvenlik politikası (CSP) ve sayfa erişimi
```

## CI/CD ve otomasyon

| Ne | Nerede | Ne yapar |
|---|---|---|
| **CI** | `.github/workflows/ci.yml` (GitHub Actions) | Her push ve pull request'te `npm ci`, tip kontrolü, lint, build ve canlıda çalışan paketler için güvenlik denetimi (`npm audit`, yüksek ve kritik seviye). Gizli anahtar gerektirmez. |
| **CD** | Vercel | `main`'e giren her değişiklik canlıya çıkar (adres Vercel projesinde). Her pull request için ayrı bir önizleme adresi açılır; bağlantıyı `vercel[bot]` PR'a yorum olarak yazar. Sunucu bölgesi Dublin (`dub1`), ortam değişkenleri Vercel'de tutulur. |
| **Dependabot** | `.github/dependabot.yml` | Haftada bir npm paketlerinin küçük (minor/patch) güncellemelerini tek bir PR'da toplar; ayda bir GitHub Actions sürümlerini günceller. Büyük sürümleri (Next 16, Tailwind 4, TypeScript 7 gibi) önermez, çünkü bunlar kodu bozar ve ayrı bir çalışma olarak yapılır. Güvenlik açığı çıkan paketler için ayrıca güvenlik güncellemesi açar. |
| **Anahtar koruması** | GitHub → Settings → Advanced Security | Secret Protection repoda unutulan anahtarları bulur; Push protection içinde anahtar olan commit'i daha GitHub'a ulaşmadan reddeder. |
| **Branch koruması** | GitHub → Settings → Rules → `main koruması` | `main`'e doğrudan push yapılamaz; değişiklik pull request ile gelir ve **Tip, lint, build** kontrolü geçmeden merge edilemez. Force push ve dal silme engelli. |

## Çalışma akışı

Her değişiklik bir dalda yapılır ve pull request ile `main`'e girer:

```bash
git switch main && git pull            # en güncel hâlden başla
git switch -c tasarim/takvim-renkleri  # kısa, açıklayıcı bir dal adı
# ... değişiklikleri yap, yerelde dene ...
npm run typecheck && npm run lint      # CI'dan önce yerelde kontrol
git add -A && git commit -m "Takvim renkleri güncellendi"
git push -u origin tasarim/takvim-renkleri
```

GitHub'da çıkan **Compare & pull request** ile PR açılır. CI yeşil olunca ve Vercel önizlemesinde denendikten sonra **Merge pull request**, ardından **Delete branch**. Son olarak yerelde `git switch main && git pull`.

**Dependabot PR'ları:** CI yeşilse önizlemede giriş, rezervasyon ve çıkış denenir, sonra merge edilir. CI kırmızıysa merge edilmez; PR kapatılır. PR'a yorum olarak yazılabilen komutlar:

- `@dependabot rebase`: PR'ı güncel `main`'e göre yeniden hazırlar (çakışma varsa).
- `@dependabot recreate`: PR'ı baştan oluşturur (yeni önizleme gerekirse).

**Veritabanı değişiklikleri** Vercel ile otomatik gitmez: yeni bir `supabase/0N_*.sql` dosyası, kodu canlıya almadan önce Supabase SQL Editor'de elle çalıştırılır ve `01_schema.sql` de aynı şekilde güncellenir.

Geliştirici notları için `CLAUDE.md`, güvenlik tasarımı için `SECURITY.md`.

Arka plan fotoğrafı: Bence Balla-Schottner, [Unsplash](https://unsplash.com) (Unsplash lisansı).
