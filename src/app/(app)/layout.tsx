import { redirect } from "next/navigation";
import { getProfile, getUser } from "@/lib/auth";
import AppHeader from "@/components/AppHeader";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const profile = await getProfile();
  if (!profile) {
    // Oturum varken profil okunamıyorsa (ör. veritabanı güncellemesi çalıştırılmamış) /login'e yollamak
    // middleware ile sonsuz yönlendirme döngüsü yaratır; bunun yerine hata ekranı gösterilir.
    if (await getUser()) throw new Error("profile_unavailable");
    redirect("/login");
  }

  return (
    <div className="min-h-screen">
      <AppHeader name={profile.name} isAdmin={profile.isAdmin} />
      <main className="mx-auto max-w-4xl px-4 pb-16 pt-2">{children}</main>
    </div>
  );
}
