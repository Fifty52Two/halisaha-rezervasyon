/** Oturum çerezleri: tarayıcıdaki JavaScript okuyamaz (olası bir XSS oturumu çalamaz). */
export const SESSION_COOKIE = {
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "lax",
  path: "/",
} as const;
