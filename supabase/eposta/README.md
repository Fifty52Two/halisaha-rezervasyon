# Üyelik e-postaları

Bu e-postaları uygulama değil Supabase gönderir. Dosyanın içeriğini Supabase → **Authentication → Emails** altındaki şablona yapıştırın.

| Dosya | Supabase'deki şablon | Konu (Subject) |
|---|---|---|
| `1-kayit-kodu.html` | Confirm sign up | `Doğrulama kodun: {{ .Token }}` |
| `2-sifre-sifirlama.html` | Reset password | `Şifreni yenile` |
| `3-sifre-degisti.html` | Security → Password changed (açılması gerekir) | `Şifren değişti` |

`{{ ... }}` alanlarını Supabase doldurur, değiştirmeyin. Authentication → URL Configuration'daki **Site URL** sonunda `/` olmadan `https://gtuhalisaha.com.tr` olmalı; bağlantılar ve logo ondan üretilir.
Diğer e-postalar (onay, ret, iptal, dekont) `src/lib/email/templates.ts` içindedir.
