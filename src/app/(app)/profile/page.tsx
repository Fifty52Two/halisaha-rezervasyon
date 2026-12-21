import { redirect } from "next/navigation";
import { getProfile } from "@/lib/auth";
import { dateWithYear } from "@/lib/time";
import PushToggle from "@/components/PushToggle";
import NameForm from "./NameForm";
import PhoneForm from "./PhoneForm";
import PasswordForm from "./PasswordForm";
import MfaSection from "./MfaSection";

function nameLockedUntil(changedAt: string | null): string | null {
  if (!changedAt) return null;
  const unlock = new Date(new Date(changedAt).getTime() + 30 * 86_400_000);
  return unlock.getTime() > Date.now() ? dateWithYear(unlock.toISOString().slice(0, 10)) : null;
}

export default async function ProfilePage() {
  const profile = await getProfile();
  if (!profile) redirect("/login");

  return (
    <div className="space-y-6">
      <h1 className="font-display text-3xl font-semibold">Profil</h1>

      <section className="space-y-3 rounded-2xl bg-glass backdrop-blur-md p-5 ring-1 ring-line">
        <h2 className="text-lg font-bold">Bilgilerin</h2>
        <p className="text-sm text-chalk-2">E-posta: {profile.email}</p>
        <NameForm currentName={profile.name} lockedUntil={nameLockedUntil(profile.nameChangedAt)} />
        <p className="text-sm text-chalk-2">Bu isim, rezervasyonlarında oyuncu listesinin ilk satırına yazılır.</p>
        <div className="border-t border-line pt-4">
          <PhoneForm currentPhone={profile.phone} />
        </div>
      </section>

      <section className="rounded-2xl bg-glass backdrop-blur-md p-5 ring-1 ring-line">
        <PushToggle
          description={
            profile.isAdmin
              ? "Yeni saha istekleri ve kendi rezervasyonlarının onayı için bu cihaza bildirim gelsin."
              : "Saha isteğin onaylanınca ya da reddedilince bu cihaza bildirim gelsin."
          }
        />
      </section>

      <section className="space-y-3 rounded-2xl bg-glass backdrop-blur-md p-5 ring-1 ring-line">
        <h2 className="text-lg font-bold">Şifre</h2>
        <PasswordForm />
      </section>

      <section className="space-y-3 rounded-2xl bg-glass backdrop-blur-md p-5 ring-1 ring-line">
        <h2 className="text-lg font-bold">İki adımlı doğrulama</h2>
        <MfaSection />
      </section>
    </div>
  );
}
