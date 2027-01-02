import "server-only";
import { escapeHtml } from "@/lib/escape";
import { dateLong, sessionRange } from "@/lib/time";

/**
 * Uygulamanın gönderdiği e-postalar. Üyelik e-postaları (kayıt kodu, şifre sıfırlama) Supabase'den gider;
 * aynı tasarımdaki kopyaları supabase/eposta/ klasöründedir, tasarım değişirse ikisi birlikte değişir.
 * Düzen tablo ve satır içi stil ile: Gmail ve Outlook başka türlüsünü güvenilir göstermez.
 * Tüm kullanıcı kaynaklı metinler escapeHtml'den geçer (OWASP A03).
 */
const FONT = "font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";

function appUrl(): string {
  const base = (process.env.NEXT_PUBLIC_APP_URL ?? "").replace(/\/$/, "");
  return /^https?:\/\//.test(base) ? base : "";
}

/**
 * Açık zemin asıl görünümdür; koyu modu destekleyen uygulamalar (Apple Mail, iOS, Outlook) aşağıdaki renkleri alır.
 * Outlook sınıfları [data-ogsc]/[data-ogsb] altında arar. Maç kutusu iki modda da koyudur.
 */
const DARK: [selector: string, css: string][] = [
  [".m-bg", "background:#0E1712!important"],
  [".m-card", "background:#18251D!important"],
  [".m-ink", "color:#E4E8DE!important"],
  [".m-soft", "color:#A3B0A4!important"],
  [".m-box", "background:#22332A!important;color:#E4E8DE!important"],
];
const DARK_CSS = `@media (prefers-color-scheme:dark){${DARK.map(([s, c]) => `${s}{${c}}`).join("")}}${DARK.map(
  ([s, c]) => `[data-ogsc] ${s},[data-ogsb] ${s}{${c}}`
).join("")}`;

function layout(input: { title: string; preview: string; body: string }): string {
  const base = escapeHtml(appUrl());
  const logo = base
    ? `<td style="padding-right:10px"><img src="${base}/icon.png" width="28" height="28" alt="" style="display:block;border:0"></td>`
    : "";
  const site = base
    ? `<a class="m-soft" href="${base}" style="color:#66756A;text-decoration:underline">${base.replace(/^https?:\/\//, "")}</a>`
    : "GTU Halısaha";
  return `<!doctype html>
<html lang="tr">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><meta name="color-scheme" content="light dark"><meta name="supported-color-schemes" content="light dark"><meta name="format-detection" content="telephone=no,date=no,address=no,email=no"><title>${escapeHtml(input.title)}</title>
<style>:root{color-scheme:light dark}${DARK_CSS}</style></head>
<body class="m-bg" style="margin:0;padding:0;background:#EEF1EA">
<div style="display:none;max-height:0;overflow:hidden">${escapeHtml(input.preview)}</div>
<table class="m-bg" role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#EEF1EA"><tr><td align="center" style="padding:28px 12px 36px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:480px">
<tr><td style="padding:0 4px 16px"><table role="presentation" cellpadding="0" cellspacing="0"><tr>${logo}<td class="m-ink" style="${FONT};font-size:16px;font-weight:700;color:#1B2A20">GTU Halısaha</td></tr></table></td></tr>
<tr><td class="m-card" style="background:#FFFFFF;border-radius:16px;padding:30px 26px">
<div class="m-ink" style="${FONT};font-size:16px;line-height:1.55;color:#33413A">
<h1 class="m-ink" style="margin:0 0 12px;font-size:25px;line-height:1.25;letter-spacing:-0.3px;color:#1B2A20">${escapeHtml(input.title)}</h1>
${input.body}
</div></td></tr>
<tr><td class="m-soft" style="${FONT};padding:18px 4px 0;font-size:13px;line-height:1.5;color:#66756A">${site}</td></tr>
</table>
</td></tr></table>
</body>
</html>`;
}

const p = (html: string) => `<p style="margin:0 0 16px">${html}</p>`;
const hello = (name: string) => p(`Merhaba ${escapeHtml(name)},`);
const quote = (text: string) =>
  `<p class="m-box" style="margin:0 0 16px;padding:13px 16px;background:#EEF1EA;border-radius:10px;white-space:pre-wrap;color:#1B2A20">${escapeHtml(text)}</p>`;

/** Kutunun sol şeridi durumu söyler. */
const TONE = { ok: "#A9C964", wait: "#CDAA5E", off: "#C9705E" } as const;

/**
 * Maçın günü ve saati, saha yeşili bir bilet: solda takvim günü, sağda saat.
 * Yazılar kendi bağlantımızın içinde, çünkü Gmail ve iOS çıplak tarih/saati mavi takvim bağlantısına çevirir.
 */
function match(date: string, time: string, tone: keyof typeof TONE = "ok"): string {
  const [day = "", month = "", ...weekday] = dateLong(date).split(" ");
  const href = appUrl() ? ` href="${escapeHtml(`${appUrl()}/reservations`)}"` : "";
  const t = (text: string, css: string) => `<a${href} style="display:block;text-decoration:none;${css}">${escapeHtml(text)}</a>`;
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="#1D3326" style="margin:4px 0 20px;background:#1D3326;border-radius:12px;border-left:6px solid ${TONE[tone]}"><tr>
<td width="76" align="center" style="${FONT};width:76px;padding:16px 8px;border-right:1px dashed #4A6353">${t(day, "font-size:32px;line-height:1;font-weight:700;color:#F0F3EB")}${t(month, "padding-top:5px;font-size:14px;line-height:1.2;color:#C3CDBF")}</td>
<td style="${FONT};padding:16px 18px">${t(sessionRange(time), "font-size:25px;line-height:1.1;font-weight:700;white-space:nowrap;color:#F0F3EB")}${t(weekday.join(" "), "padding-top:6px;font-size:15px;line-height:1.2;color:#C3CDBF")}</td>
</tr></table>`;
}

function button(path: string, label: string): string {
  const base = appUrl();
  if (!base) return "";
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:22px 0 0"><tr><td align="center" bgcolor="#A9C964" style="background:#A9C964;border-radius:10px"><a href="${escapeHtml(base + path)}" style="display:block;${FONT};font-size:16px;color:#1B2A20;font-weight:700;padding:14px 20px;text-decoration:none">${escapeHtml(label)}</a></td></tr></table>`;
}

const whenText = (date: string, time: string) => `${dateLong(date)}, ${sessionRange(time)}`;

export function bookingApprovedEmail(input: { name: string; date: string; time: string; hasReceipt: boolean }) {
  return {
    subject: `Saha senin: ${whenText(input.date, input.time)}`,
    html: layout({
      title: "Rezervasyonun onaylandı",
      preview: `${whenText(input.date, input.time)} için saha senin.`,
      body: `${hello(input.name)}${p("Saha senin. İyi maçlar!")}${match(input.date, input.time)}${
        input.hasReceipt ? "" : p("Ödeme dekontunu Rezervasyonlarım sayfasından yükleyebilirsin.")
      }${button("/reservations", "Rezervasyonlarım")}`,
    }),
  };
}

export function bookingRejectedEmail(input: { name: string; date: string; time: string; reason: string }) {
  return {
    subject: `Saha isteğin onaylanmadı: ${whenText(input.date, input.time)}`,
    html: layout({
      title: "İsteğin onaylanmadı",
      preview: `Sebep: ${input.reason}`,
      body: `${hello(input.name)}${p("Bu saat için isteğin onaylanmadı.")}${match(input.date, input.time, "off")}${p(
        "Yönetimin notu:"
      )}${quote(input.reason)}${button("/", "Başka saat seç")}`,
    }),
  };
}

export function bookingCancelledEmail(input: { name: string; date: string; time: string; reason: string }) {
  return {
    subject: `Rezervasyonun iptal edildi: ${whenText(input.date, input.time)}`,
    html: layout({
      title: "Rezervasyonun iptal edildi",
      preview: `Sebep: ${input.reason}`,
      body: `${hello(input.name)}${p("Bu rezervasyonun yönetim tarafından iptal edildi.")}${match(input.date, input.time, "off")}${p("Yönetimin notu:")}${quote(input.reason)}${p("Takım arkadaşlarına da haber vermeyi unutma.")}${button("/", "Başka saat seç")}`,
    }),
  };
}

export function receiptReminderEmail(input: { name: string; date: string; time: string; reminder: number }) {
  return {
    subject: `${input.reminder > 1 ? "Hatırlatma: " : ""}Dekontunu bekliyoruz`,
    html: layout({
      title: "Dekontun eksik",
      preview: `${whenText(input.date, input.time)} maçının ödeme dekontu henüz yüklenmedi.`,
      body: `${hello(input.name)}${p("Bu maçın ödeme dekontu henüz yüklenmedi.")}${match(input.date, input.time, "wait")}${p(
        "Fotoğraf ya da PDF olarak yükleyebilirsin."
      )}${button("/reservations", "Dekont yükle")}`,
    }),
  };
}

export function warningEmail(input: { name: string; subject: string; message: string }) {
  return {
    subject: input.subject,
    html: layout({
      title: input.subject,
      preview: input.message.slice(0, 120),
      body: `${hello(input.name)}${quote(input.message)}${p("GTU Halısaha yönetimi")}`,
    }),
  };
}

export function feedbackEmail(input: { senderName: string; senderEmail: string; message: string }) {
  return {
    subject: `Geri bildirim: ${input.senderName}`,
    html: layout({
      title: "Yeni geri bildirim",
      preview: input.message.slice(0, 120),
      body: `${p(`<strong>${escapeHtml(input.senderName)}</strong><br>${escapeHtml(input.senderEmail)}`)}${quote(input.message)}${p(
        "Yanıtla dersen cevabın doğrudan ona gider."
      )}`,
    }),
  };
}
