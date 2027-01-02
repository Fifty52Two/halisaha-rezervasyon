# Üyelik e-postaları

Bu e-postaları uygulama değil Supabase gönderir. Dosyanın içeriğini Supabase → **Authentication → Emails** altındaki şablona yapıştırın.

| Dosya | Supabase'deki şablon | Konu (Subject) |
|---|---|---|
| `1-kayit-kodu.html` | Confirm sign up | `Doğrulama kodun: {{ .Token }}` |
| `2-sifre-sifirlama.html` | Reset password | `Şifreni yenile` |
| `3-sifre-degisti.html` | Security → Password changed (açılması gerekir) | `Şifren değişti` |

Kod uzunluğu ve süresi: Authentication → Sign In / Providers → Email → **Email OTP length** `6`, **Email OTP expiration** `3600` saniye. Yeni kod istemek öncekini geçersiz kılar.

`{{ ... }}` alanlarını Supabase doldurur, değiştirmeyin. Authentication → URL Configuration'daki **Site URL** sonunda `/` olmadan `https://gtuhalisaha.com.tr` olmalı; bağlantılar ve logo ondan üretilir.

Tasarım `src/lib/email/templates.ts` ile aynıdır (`layout`, `button`); biri değişirse öteki de değişir.
Diğer e-postalar (onay, ret, iptal, dekont) `src/lib/email/templates.ts` içindedir.
