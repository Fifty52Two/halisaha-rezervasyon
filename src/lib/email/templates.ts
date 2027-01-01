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

function layout(input: { title: string; preview: string; body: string }): string {
  const base = escapeHtml(appUrl());
  const logo = base
    ? `<td style="padding-right:12px"><img src="${base}/icon.png" width="36" height="36" alt="" style="display:block;border:0"></td>`
    : "";
  return `<!doctype html>
<html lang="tr">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><meta name="color-scheme" content="light"><title>${escapeHtml(input.title)}</title></head>
<body style="margin:0;padding:0;background:#E9EDE4">
<div style="display:none;max-height:0;overflow:hidden">${escapeHtml(input.preview)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#E9EDE4"><tr><td align="center" style="padding:28px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:480px;background:#FFFFFF;border-radius:16px;overflow:hidden">
<tr><td style="background:#132019;padding:18px 28px"><table role="presentation" cellpadding="0" cellspacing="0"><tr>${logo}<td style="${FONT};font-size:18px;font-weight:700;color:#E4E8DE">GTU Halısaha</td></tr></table></td></tr>
<tr><td style="${FONT};padding:28px;font-size:16px;line-height:1.55;color:#26332A">
<h1 style="margin:0 0 14px;font-size:22px;line-height:1.3;color:#132019">${escapeHtml(input.title)}</h1>
${input.body}
</td></tr>
</table>
</td></tr></table>
</body>
</html>`;
}

const p = (html: string) => `<p style="margin:0 0 14px">${html}</p>`;
const hello = (name: string) => p(`Merhaba ${escapeHtml(name)},`);
const quote = (text: string) =>
  `<p style="margin:0 0 14px;padding:12px 16px;background:#F3F5EF;border-radius:10px;white-space:pre-wrap">${escapeHtml(text)}</p>`;

/** Maçın günü ve saati: e-postada ilk bakılan bilgi. */
function match(date: string, time: string, color = "#8AAE37"): string {
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 18px"><tr>
<td style="border-left:4px solid ${color};background:#F3F5EF;border-radius:0 10px 10px 0;padding:12px 16px;${FONT}">
<div style="font-size:14px;color:#56655A">${escapeHtml(dateLong(date))}</div>
<div style="font-size:22px;font-weight:700;color:#132019">${escapeHtml(sessionRange(time))}</div></td></tr></table>`;
}

function button(path: string, label: string): string {
  const base = appUrl();
  if (!base) return "";
  return `<p style="margin:20px 0 4px"><a href="${escapeHtml(base + path)}" style="display:inline-block;background:#A9C964;color:#132019;font-weight:700;padding:13px 24px;border-radius:10px;text-decoration:none">${escapeHtml(label)}</a></p>`;
}

const whenText = (date: string, time: string) => `${dateLong(date)}, ${sessionRange(time)}`;

export function bookingApprovedEmail(input: { name: string; date: string; time: string; hasReceipt: boolean }) {
  return {
    subject: `Saha senin: ${whenText(input.date, input.time)}`,
    html: layout({
      title: "Rezervasyonun onaylandı",
      preview: `${whenText(input.date, input.time)} için saha senin.`,
      body: `${hello(input.name)}${p("Saha senin, iyi maçlar!")}${match(input.date, input.time)}${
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
      body: `${hello(input.name)}${p("Bu saat için isteğin onaylanmadı.")}${match(input.date, input.time, "#C9705E")}${p(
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
      body: `${hello(input.name)}${p("Bu rezervasyonun yönetim tarafından iptal edildi.")}${match(
        input.date,
        input.time,
        "#C9705E"
      )}${p("Yönetimin notu:")}${quote(input.reason)}${p("Takım arkadaşlarına da haber vermeyi unutma.")}${button("/", "Başka saat seç")}`,
    }),
  };
}

export function receiptReminderEmail(input: { name: string; date: string; time: string; reminder: number }) {
  return {
    subject: `${input.reminder > 1 ? "Hatırlatma: " : ""}Dekontunu bekliyoruz`,
    html: layout({
      title: "Dekontun eksik",
      preview: `${whenText(input.date, input.time)} maçının ödeme dekontu henüz yüklenmedi.`,
      body: `${hello(input.name)}${p("Bu maçın ödeme dekontu henüz yüklenmedi.")}${match(input.date, input.time, "#CDAA5E")}${p(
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
