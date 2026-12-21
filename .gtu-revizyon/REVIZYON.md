# GTU Pitch — Revizyon talimatı (halı saha uygulaması)

`kur.sh` dosyaları yerleştirdi: `app/theme.css` (layout'a import edildi) ve `components/gtu-pitch/` altında
`SoccerBall.tsx`, `JerseyDayChip.tsx`, `FoosballLineup.tsx`, `foosball.css`. Gün seçici satırını saran div'e `jchip-row` class'ı ver.
Görsel referans: `.gtu-revizyon/preview.png`.

Genel kural: Tenis uygulamasıyla (gtutennis.com.tr) aynı iskelet ve davranış, kendi renk dünyası.
Saf `#FFFFFF` yazı/zemin ve neon `#DFFF4F` hiçbir yerde kalmasın; tüm renkler `theme.css` token'larından gelsin.

## 1. İsim ve logo
- "GTÜ Halı Saha" → **GTU Pitch** (Ü değil U; tenis "GTU Tenis" ile aynı yazım). Sekme başlığı: `GTU Pitch — Saha Rezervasyon`.
- Sidebar'daki saha ikonu/emojisi → `<SoccerBall size={34} />`.
- Favicon da aynı top olabilir.

## 2. Header (Takvim, Profil, Yönetim — tüm sayfalar)
- Hamburger ve "Geri bildirim" şu an içerik konteynerinin (max-width) içinde sıkışık. Header'ı konteynerin **dışına** al, tam genişlik yap: `.app-header` sınıfı (`theme.css`). Hamburger en solda, "Geri bildirim" en sağda, başlık ortada — tenisteki gibi.
- "Geri bildirim" butonu `.btn-secondary` stilinde.

## 3. Gün seçici → forma
- Kare kutuları kaldır, her gün için `<JerseyDayChip />` kullan (formanın sırtı: üstte gün kısaltması, numara = ayın günü, altta ay).
- Seçili gün: turf renkli forma. Diğerleri: koyu forma.
- Kullanıcının o gün rezervasyonu varsa (şu an turuncu nokta): sol kolda altın **kaptan bandı** (`hasMyReservation`).
- Bugün (şu an siyah nokta): forma altında küçük nokta (`isToday`).
- Mobilde yatay kaydırılabilir satır, scroll-snap.

## 4. Sidebar (hamburger menü)
- Zemin `--pitch-900`, kenar `--line`. Yapı `theme.css`teki `.drawer*` sınıfları.
- Aktif öğe: neon dolu blok yerine `--turf-soft` zemin + `--turf` yazı (tenisteki aktif öğe mantığı).
- Her menü öğesine ince çizgi ikon (tenisteki gibi): Takvim, Rezervasyonlarım, Profil, Yönetim.
- "Çıkış yap": `--card` (kısılmış kırmızı), salmon değil.
- Menü açıkken arkadaki sayfa: `.drawer-overlay` → karartma + `backdrop-filter: blur(6px)`.
- Not: sol alttaki "N" Next.js dev göstergesi, production'da çıkmaz; dev'de çakışmasın diye `next.config` içinde `devIndicators: false` yapılabilir.

## 5. Renkleri kıs (sarı, kırmızı, fosfor yeşil)
- Fosfor yeşil `#DFFF4F` → `--turf #A9C964`
- Sarı rezervasyon çerçevesi → `--armband #CDAA5E`; kalın 2px tam çerçeve yerine `.slot--mine` (ince kenar + sol şerit + hafif altın gradyan).
- Kırmızı/salmon → `--card #C9705E`
- Yazı beyazı → `--chalk #E4E8DE`; ikincil `--chalk-2`; "Geçmiş" `--chalk-3`.

## 6. Rezervasyonlarım kartı
- `.slot--mine` uygula. Butonlar: "Oyuncular" `.btn-secondary`, "Diziliş" `.btn-primary`, "İptal et" `.btn-danger`.

## 7. Profil ve Yönetim → Ayarlar formları
- Bembeyaz input kutuları kaldır: tüm input/select/time alanları `theme.css`teki koyu stil (`--pitch-800` zemin, `--chalk` yazı, `color-scheme: dark`).
- "İsmi kaydet", "Şifreyi değiştir": `.btn-secondary`. "Ayarları kaydet": `.btn-primary`.
- Kart zeminleri `--pitch-900`, kenar `--line`.

## 8. Diziliş → langırt
- Mevcut serbest yerleşimli saha görünümünü `<FoosballLineup teamA={...} teamB={...} onSwap={...} />` ile değiştir.
- Oyuncular çubuklara eşit aralıkla dizildiği için baş harf rozetleri ve isim etiketleri artık üst üste binemez (eski sorun: KK / FF çakışması).
- `onSwap`'ı mevcut diziliş kaydetme mantığına bağla. Takımlar 5–7 kişi için test et (10–14 toplam).
- Masa köşeden bakış: açı `--tilt` / `--spin` CSS değişkenleriyle.

## Kontrol listesi
- [ ] Hiçbir yerde `#fff`, `white`, `#DFFF4F` kalmadı (grep ile ara).
- [ ] Gövde yazıları zemine karşı en az 4.5:1 kontrast.
- [ ] Header hamburger/geri bildirim ekran kenarlarında, 375px genişlikte de sığıyor.
- [ ] Menü açıkken arka plan bulanık ve karartılmış.
- [ ] Diziliş 10, 12, 14 kişiyle çakışmasız.
