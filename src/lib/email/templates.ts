import "server-only";
import { escapeHtml } from "@/lib/escape";
import { dateLong, sessionRange } from "@/lib/time";

// Tüm kullanıcı kaynaklı metinler escapeHtml'den geçer (OWASP A03).
function layout(title: string, body: string): string {
  return `
  <div style="font-family:Arial,sans-serif;max-width:480px;margin:0 auto;border:1px solid #D2E3CD;border-radius:12px;overflow:hidden">
    <div style="background:#132019;padding:20px 28px">
      <h2 style="color:#ffffff;margin:0;font-size:18px">${escapeHtml(title)}</h2>
      <p style="color:#AEB8A8;margin:4px 0 0;font-size:13px">GTU Halısaha</p>
    </div>
    <div style="padding:24px 28px;color:#172414;font-size:15px;line-height:1.6">${body}</div>
  </div>`;
}

/** Uygulamanın tam adresi (e-postadaki bağlantılar için). Tanımlı değilse bağlantı eklenmez. */
function appLink(path: string, label: string): string {
  const base = (process.env.NEXT_PUBLIC_APP_URL ?? "").replace(/\/$/, "");
  if (!/^https?:\/\//.test(base)) return "";
  return `<p><a href="${escapeHtml(base + path)}" style="display:inline-block;background:#A9C964;color:#172414;font-weight:bold;padding:10px 18px;border-radius:10px;text-decoration:none">${escapeHtml(label)}</a></p>`;
}

const whenText = (date: string, time: string) => `${dateLong(date)}, ${sessionRange(time)}`;

export function bookingCancelledEmail(input: {
  name: string;
  date: string;
  time: string;
  reason: string;
}): { subject: string; html: string } {
  const when = whenText(input.date, input.time);
  return {
    subject: "Halı saha rezervasyonun iptal edildi",
    html: layout(
      "Rezervasyonun iptal edildi",
      `<p>Merhaba ${escapeHtml(input.name)},</p>
       <p><strong>${escapeHtml(when)}</strong> halı saha rezervasyonun yönetim tarafından iptal edildi.</p>
       <p>Sebep: ${escapeHtml(input.reason)}</p>
       <p>Lütfen oyuncu listendeki arkadaşlarına da haber ver.</p>`
    ),
  };
}

export function bookingApprovedEmail(input: { name: string; date: string; time: string }) {
  const when = whenText(input.date, input.time);
  return {
    subject: "Halı saha rezervasyonun onaylandı",
    html: layout(
      "Rezervasyonun onaylandı",
      `<p>Merhaba ${escapeHtml(input.name)},</p>
       <p><strong>${escapeHtml(when)}</strong> için saha isteğin onaylandı. Saha senin!</p>
       <p>Maçtan sonra ödeme dekontunu Rezervasyonlarım sayfasından yüklemeyi unutma.</p>
       ${appLink("/reservations", "Rezervasyonlarım")}`
    ),
  };
}

export function bookingRejectedEmail(input: { name: string; date: string; time: string; reason: string }) {
  const when = whenText(input.date, input.time);
  return {
    subject: "Halı saha isteğin onaylanmadı",
    html: layout(
      "İsteğin onaylanmadı",
      `<p>Merhaba ${escapeHtml(input.name)},</p>
       <p><strong>${escapeHtml(when)}</strong> için saha isteğin yönetim tarafından onaylanmadı.</p>
       <p>Sebep: ${escapeHtml(input.reason)}</p>
       <p>Takvimden başka bir saat seçebilirsin.</p>
       ${appLink("/", "Takvime git")}`
    ),
  };
}

export function receiptReminderEmail(input: { name: string; date: string; time: string; reminder: number }) {
  const when = whenText(input.date, input.time);
  return {
    subject: input.reminder > 1 ? "Hatırlatma: halı saha dekontu bekleniyor" : "Halı saha dekontunu yükle",
    html: layout(
      "Dekont bekleniyor",
      `<p>Merhaba ${escapeHtml(input.name)},</p>
       <p><strong>${escapeHtml(when)}</strong> maçının ödeme dekontu henüz yüklenmedi.</p>
       <p>Rezervasyonlarım sayfasındaki <strong>Dekont yükle</strong> düğmesiyle fotoğrafını ya da PDF'ini ekleyebilirsin.</p>
       ${appLink("/reservations", "Dekont yükle")}
       <p style="color:#5E7566;font-size:13px">Yükledikten sonra bu e-postayı dikkate alma.</p>`
    ),
  };
}

export function warningEmail(input: { name: string; subject: string; message: string }) {
  return {
    subject: input.subject,
    html: layout(
      input.subject,
      `<p>Merhaba ${escapeHtml(input.name)},</p>
       <p style="white-space:pre-wrap">${escapeHtml(input.message)}</p>`
    ),
  };
}

export function feedbackEmail(input: { senderName: string; senderEmail: string; message: string }) {
  return {
    subject: "Yeni geri bildirim — GTU Halısaha",
    html: layout(
      "Yeni geri bildirim",
      `<p style="color:#5E7566;font-size:13px">Gönderen: ${escapeHtml(input.senderName)} (${escapeHtml(input.senderEmail)})</p>
       <p style="white-space:pre-wrap">${escapeHtml(input.message)}</p>`
    ),
  };
}
