"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { emailSchema, nameSchema, otpSchema, passwordSchema, phoneSchema, tokenHashSchema } from "@/lib/validation";
import type { ActionResult } from "@/types";

function appUrl(): string {
  return process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";
}

/** Aynı adrese son bir dakikada zaten kod gönderilmiş (saatlik genel sınır değil). */
const codeJustSent = (error: { message: string } | null) => /for security purposes/i.test(error?.message ?? "");

const fail = (error: string): ActionResult => ({ ok: false, error });

export async function login(input: { email: string; password: string }): Promise<ActionResult> {
  const email = emailSchema.safeParse(input.email);
  if (!email.success || typeof input.password !== "string" || input.password.length === 0) {
    return fail("E-posta veya şifre hatalı.");
  }
  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({ email: email.data, password: input.password });
  if (error) {
    if (error.message.includes("Email not confirmed")) {
      // Supabase bunu ancak şifre doğruysa söyler; kişi kod ekranına döner, oradan yeni kod isteyebilir.
      redirect(`/verify?email=${encodeURIComponent(email.data)}`);
    }
    // Hesabın var olup olmadığını belli etmeyen tek mesaj (OWASP A07: kullanıcı numaralandırma).
    return fail("E-posta veya şifre hatalı.");
  }
  redirect("/");
}

export async function register(input: { name: string; email: string; phone: string; password: string }): Promise<ActionResult> {
  const name = nameSchema.safeParse(input.name);
  if (!name.success) return fail("Ad ve soyadını gir (3–60 karakter).");
  const phone = phoneSchema.safeParse(input.phone);
  if (!phone.success || !phone.data) return fail("Geçerli bir telefon numarası gir. Örnek: 0532 123 45 67");
  const email = emailSchema.safeParse(input.email);
  if (!email.success) return fail("Geçerli bir e-posta adresi gir.");
  const password = passwordSchema.safeParse(input.password);
  if (!password.success) return fail("Şifre en az 8, en fazla 72 karakter olmalı.");

  const supabase = await createClient();
  const { error } = await supabase.auth.signUp({
    email: email.data,
    password: password.data,
    options: { data: { name: name.data, phone: phone.data }, emailRedirectTo: `${appUrl()}/auth/callback` },
  });

  if (error && !codeJustSent(error)) {
    if (/rate limit|over_email_send_rate_limit/i.test(error.message)) {
      return fail("Çok fazla deneme yapıldı. Biraz bekleyip tekrar dene.");
    }
    if (/password/i.test(error.message)) {
      return fail("Bu şifre kabul edilmedi. Daha uzun ya da daha karmaşık bir şifre seç.");
    }
    return fail("Kayıt tamamlanamadı. Lütfen tekrar dene.");
  }

  // Adres zaten kayıtlı olsa da aynı sayfaya gidilir; hesabın varlığı belli edilmez (OWASP A07).
  redirect(`/verify?email=${encodeURIComponent(email.data)}&sent=1`);
}

export async function verifyEmail(input: { email: string; token: string }): Promise<ActionResult> {
  const email = emailSchema.safeParse(input.email);
  const token = otpSchema.safeParse(input.token);
  if (!email.success || !token.success) return fail("Kod hatalı veya süresi dolmuş.");

  const supabase = await createClient();
  const { error } = await supabase.auth.verifyOtp({ email: email.data, token: token.data, type: "signup" });
  if (error) return fail(`Kod eşleşmedi ya da süresi dolmuş. ${email.data} adresine gelen en son kodu gir.`);
  redirect("/");
}

export async function resendVerification(input: { email: string }): Promise<ActionResult> {
  const email = emailSchema.safeParse(input.email);
  if (!email.success) return fail("Geçerli bir e-posta adresi gir.");
  const supabase = await createClient();
  const { error } = await supabase.auth.resend({ type: "signup", email: email.data });
  // Kod az önce gittiyse aynı yanıt verilir: hem doğrudur hem de hesabın varlığını belli etmez (OWASP A07).
  if (error && !codeJustSent(error)) return fail("Kod gönderilemedi. Birkaç dakika sonra tekrar dene.");
  return { ok: true };
}

export async function logout(): Promise<void> {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/login");
}

export async function forgotPassword(input: { email: string }): Promise<ActionResult> {
  const email = emailSchema.safeParse(input.email);
  if (email.success) {
    const supabase = await createClient();
    await supabase.auth.resetPasswordForEmail(email.data, {
      redirectTo: `${appUrl()}/auth/callback?next=/reset-password`,
    });
  }
  // Adres kayıtlı olsun olmasın aynı yanıt (OWASP A07).
  return { ok: true, message: "Bu adres kayıtlıysa şifre sıfırlama bağlantısı gönderildi." };
}

/**
 * Mevcut şifre sorulmadığı için kişinin e-postadaki bağlantıdan geldiği kanıtlanmalı. Bağlantıdaki tek kullanımlık
 * anahtar ancak form gönderilince harcanır; bağlantıyı önceden açan posta tarayıcıları (Outlook, okul e-postası) boşa çıkarmaz.
 * Anahtar yoksa ya da harcandıysa (ör. ilk şifre reddedildi) son bir saatte e-postayla açılmış oturum kabul edilir.
 * Şifreyle açılmış, belki başkasının eline geçmiş bir oturum buradan şifre değiştiremez.
 */
async function openedFromEmail(
  supabase: Awaited<ReturnType<typeof createClient>>,
  tokenHash: string | null | undefined
): Promise<boolean> {
  const token = tokenHashSchema.safeParse(tokenHash);
  if (token.success) {
    const { error } = await supabase.auth.verifyOtp({ token_hash: token.data, type: "recovery" });
    if (!error) return true;
  }
  const { data } = await supabase.auth.getClaims();
  const logins = (data?.claims?.amr ?? []) as { method?: string; timestamp?: number }[];
  const last = [...logins].sort((a, b) => (b.timestamp ?? 0) - (a.timestamp ?? 0))[0];
  return Boolean(last) && last.method !== "password" && (last.timestamp ?? 0) * 1000 > Date.now() - 3_600_000;
}

export async function resetPassword(input: { password: string; tokenHash?: string | null }): Promise<ActionResult> {
  const password = passwordSchema.safeParse(input.password);
  if (!password.success) return fail("Şifre en az 8, en fazla 72 karakter olmalı.");
  const supabase = await createClient();
  if (!(await openedFromEmail(supabase, input.tokenHash))) {
    return fail("Bağlantının süresi dolmuş. “Şifremi unuttum”dan yeni bağlantı iste.");
  }
  const { error } = await supabase.auth.updateUser({ password: password.data });
  if (error) return fail("Şifre güncellenemedi. Bağlantının süresi dolmuş olabilir.");
  await supabase.auth.signOut();
  return { ok: true, message: "Şifren güncellendi. Yeni şifrenle giriş yapabilirsin." };
}

export async function changePassword(input: { currentPassword: string; newPassword: string }): Promise<ActionResult> {
  const next = passwordSchema.safeParse(input.newPassword);
  if (!next.success) return fail("Yeni şifre en az 8, en fazla 72 karakter olmalı.");

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user?.email) return fail("Oturumun sona ermiş, tekrar giriş yap.");

  // Şifre değişikliği öncesi mevcut şifreyi doğrula (yeniden kimlik doğrulama).
  const { error: reauthError } = await supabase.auth.signInWithPassword({
    email: user.email,
    password: input.currentPassword,
  });
  if (reauthError) return fail("Mevcut şifre hatalı.");

  const { error } = await supabase.auth.updateUser({ password: next.data });
  if (error) return fail("Şifre güncellenemedi. Daha güçlü bir şifre dene.");
  return { ok: true, message: "Şifren güncellendi." };
}
