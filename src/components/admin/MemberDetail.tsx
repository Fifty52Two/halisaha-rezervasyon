"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import type { FormEvent } from "react";
import { deleteMember, sendWarning, setMemberAdmin } from "@/lib/actions/admin";
import { Button, Field, Notice } from "@/components/ui";
import ContactLinks from "@/components/ContactLinks";
import ReceiptViewer from "@/components/receipt/ReceiptViewer";
import { dateLong, sessionRange } from "@/lib/time";
import { useAdminAction } from "./useAdminAction";
import type { MyBooking } from "@/types";

interface Member {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  isAdmin: boolean;
}

function statusText(b: MyBooking): string {
  if (b.status === "cancelled_by_user") return b.approved ? "Kendisi iptal etti" : "İsteğini geri çekti";
  if (b.status === "cancelled_by_admin")
    return `${b.approved ? "Yönetim iptal etti" : "İstek reddedildi"}${b.cancelReason ? `: ${b.cancelReason}` : ""}`;
  if (!b.approved) return "Onay bekliyor";
  return b.receipt ? "Aktif · dekont var" : "Aktif";
}

export default function MemberDetail({
  member,
  bookings,
  isSelf,
  backHref,
}: {
  member: Member;
  bookings: MyBooking[];
  isSelf: boolean;
  backHref: string;
}) {
  const router = useRouter();
  const { pending, result, run } = useAdminAction();

  function onWarn(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const formEl = e.currentTarget;
    const form = new FormData(formEl);
    run(
      () =>
        sendWarning({
          userId: member.id,
          subject: String(form.get("subject") ?? ""),
          message: String(form.get("message") ?? ""),
        }),
      () => formEl.reset()
    );
  }

  function onDelete() {
    if (!window.confirm(`${member.name} adlı üyeyi ve tüm rezervasyonlarını silmek istediğine emin misin? Bu işlem geri alınamaz.`)) return;
    run(() => deleteMember({ userId: member.id }), () => router.push(backHref));
  }

  return (
    <section className="space-y-5 rounded-2xl bg-glass backdrop-blur-md p-5 ring-2 ring-turf">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="font-display text-2xl font-semibold">{member.name}</h2>
          <ContactLinks email={member.email} phone={member.phone} />
          {member.isAdmin && <p className="text-sm font-bold text-turf">Admin</p>}
        </div>
        <Link href={backHref} className="text-sm text-turf hover:underline">
          Listeye dön
        </Link>
      </div>

      {result && <Notice tone={result.ok ? "success" : "error"}>{result.text}</Notice>}

      <div className="space-y-2">
        <h3 className="font-bold">Son rezervasyonları</h3>
        {bookings.length === 0 ? (
          <p className="text-sm text-chalk-2">Henüz rezervasyonu yok.</p>
        ) : (
          <ul className="divide-y divide-line text-sm">
            {bookings.map((b) => (
              <li key={b.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span>
                  {dateLong(b.date)}, {sessionRange(b.time)} · {b.playerCount} kişi
                </span>
                <span className="flex items-center gap-2">
                  <span className={b.status === "active" ? "text-chalk-2" : "text-card"}>{statusText(b)}</span>
                  {b.receipt && <ReceiptViewer bookingId={b.id} title={`${member.name} · ${dateLong(b.date)}, ${sessionRange(b.time)}`} />}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>

      <form onSubmit={onWarn} className="space-y-2">
        <h3 className="font-bold">Uyarı e-postası gönder</h3>
        <Field label="Konu" id="subject" required minLength={2} maxLength={120} />
        <label htmlFor="message" className="block text-sm font-bold">
          Mesaj
        </label>
        <textarea
          id="message"
          name="message"
          required
          maxLength={2000}
          rows={4}
          className="w-full rounded-xl border border-line-strong bg-pitch-800 p-3 text-chalk focus:border-turf focus:outline-none"
        />
        <Button type="submit" variant="secondary" disabled={pending}>
          E-postayı gönder
        </Button>
      </form>

      {!isSelf && (
        <div className="flex flex-wrap gap-2 border-t border-line pt-4">
          <Button
            variant="secondary"
            disabled={pending}
            onClick={() => run(() => setMemberAdmin({ userId: member.id, isAdmin: !member.isAdmin }))}
          >
            {member.isAdmin ? "Admin yetkisini kaldır" : "Admin yap"}
          </Button>
          <Button variant="danger" disabled={pending} onClick={onDelete}>
            Üyeyi sil
          </Button>
        </div>
      )}
    </section>
  );
}
