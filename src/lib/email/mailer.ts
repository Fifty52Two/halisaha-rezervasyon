import "server-only";

export interface MailMessage {
  to: string[];
  subject: string;
  html: string;
  replyTo?: string;
}

/** E-posta gönderim soyutlaması: action'lar hangi servisin kullanıldığını bilmez. */
export interface Mailer {
  send(message: MailMessage): Promise<boolean>;
}

class BrevoMailer implements Mailer {
  constructor(private readonly apiKey: string, private readonly sender: { name?: string; email: string }) {}

  async send(message: MailMessage): Promise<boolean> {
    if (message.to.length === 0) return false;
    try {
      const res = await fetch("https://api.brevo.com/v3/smtp/email", {
        method: "POST",
        headers: { "api-key": this.apiKey, "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({
          sender: this.sender,
          to: message.to.map((email) => ({ email })),
          subject: message.subject,
          htmlContent: message.html,
          ...(message.replyTo ? { replyTo: { email: message.replyTo } } : {}),
        }),
        signal: AbortSignal.timeout(8000),
      });
      // 401 + "unrecognised IP address": Brevo → Security → Authorized IPs'te API engeli açılmış (DEPLOY.md).
      if (!res.ok) console.error("Brevo gönderimi başarısız:", res.status, (await res.text()).slice(0, 300));
      return res.ok;
    } catch (err) {
      console.error("Brevo isteği hata verdi:", err instanceof Error ? err.message : err);
      return false;
    }
  }
}

/** Anahtar tanımlı değilse e-posta göndermez, sadece loglar; "gönderildi" de demez. */
class ConsoleMailer implements Mailer {
  async send(message: MailMessage): Promise<boolean> {
    console.info(`[e-posta gönderilmedi] ${message.subject} → ${message.to.length} alıcı`);
    return false;
  }
}

/** "GTU Halısaha <noreply@alanadi.com>" ya da yalnızca "noreply@alanadi.com". */
function parseSender(from: string): { name?: string; email: string } | null {
  const m = from.trim().match(/^(?:"?([^"<]*?)"?\s*<)?([^\s<>@]+@[^\s<>@]+)>?$/);
  return m ? { ...(m[1] ? { name: m[1] } : {}), email: m[2] } : null;
}

export function getMailer(): Mailer {
  const key = process.env.BREVO_API_KEY;
  const sender = parseSender(process.env.MAIL_FROM ?? "");
  return key && sender ? new BrevoMailer(key, sender) : new ConsoleMailer();
}

export function feedbackRecipients(): string[] {
  return (process.env.FEEDBACK_RECIPIENTS ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}
