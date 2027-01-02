import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE } from "@/lib/supabase/cookies";

const LOGIN_FLOW = ["/login", "/register", "/verify", "/forgot-password"];

function startsWithAny(path: string, prefixes: string[]) {
  return prefixes.some((p) => path === p || path.startsWith(`${p}/`));
}

/**
 * İçerik güvenlik politikası: yalnızca bu istekte üretilen tek seferlik anahtarı (nonce) taşıyan script'ler çalışır.
 * Sayfaya bir şekilde sızan script çalışmaz ve dışarıya veri gönderemez. Dekontlar Supabase'den gösterilir.
 */
function contentPolicy(nonce: string): string {
  const supabase = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL!).origin;
  const dev = process.env.NODE_ENV !== "production";
  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${dev ? " 'unsafe-eval'" : ""}`,
    "style-src 'self' 'unsafe-inline'",
    `img-src 'self' data: blob: ${supabase}`,
    "font-src 'self'",
    "connect-src 'self'",
    `frame-src ${supabase}`,
    "worker-src 'self'",
    "manifest-src 'self'",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join("; ");
}

/**
 * Oturumu tazeler ve sayfa erişimini yönetir. Bu katman kullanıcı deneyimi içindir;
 * asıl yetki kontrolleri veritabanında (RLS + fonksiyonlar) ve server action'lardadır.
 */
export async function middleware(request: NextRequest) {
  const path = request.nextUrl.pathname;
  const csp = contentPolicy(btoa(crypto.randomUUID()));
  request.headers.set("Content-Security-Policy", csp); // Next.js nonce'u buradan alıp kendi script'lerine ekler
  const proceed = () => {
    const r = NextResponse.next({ request });
    r.headers.set("Content-Security-Policy", csp);
    return r;
  };
  let response = proceed();

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookieOptions: SESSION_COOKIE,
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
          response = proceed();
          cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
        },
      },
    }
  );

  const {
    data: { user },
  } = await supabase.auth.getUser();
  const redirectTo = (to: string) => {
    const r = NextResponse.redirect(new URL(to, request.url));
    // Bu istekte tazelenen oturum çerezleri yönlendirmede kaybolmasın (yoksa kullanıcı durduk yere çıkış yapar).
    response.cookies.getAll().forEach((c) => r.cookies.set(c));
    return r;
  };

  if (path.startsWith("/auth/callback")) return response;

  const isLoginFlow = startsWithAny(path, LOGIN_FLOW);
  const isReset = startsWithAny(path, ["/reset-password"]);

  if (!user) {
    return isLoginFlow || isReset ? response : redirectTo("/login");
  }

  if (isReset) return response;

  if (isLoginFlow) return redirectTo("/");

  if (startsWithAny(path, ["/admin"])) {
    const { data: profile } = await supabase.from("profiles").select("is_admin").eq("id", user.id).single();
    if (!profile?.is_admin) return redirectTo("/");
  }

  return response;
}

export const config = {
  // api/cron kendi anahtarını kontrol eder (CRON_SECRET), oturum kullanmaz.
  // Statik dosyalar (servis çalışanı sw.js ve manifest dahil) oturum kontrolünden geçmez.
  matcher: [
    "/((?!api/cron/|_next/static|_next/image|favicon.ico|sw\\.js|manifest\\.webmanifest|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|bin)$).*)",
  ],
};
