"use client";

import { remindReceipt } from "@/lib/actions/admin";
import { Button } from "@/components/ui";
import ContactLinks from "@/components/ContactLinks";
import ReceiptUpload from "@/components/receipt/ReceiptUpload";
import { dateLong, sessionRange } from "@/lib/time";
import { useAdminAction } from "./useAdminAction";
import type { MissingReceipt } from "@/types";

const shortDate = (iso: string) =>
  new Intl.DateTimeFormat("tr-TR", { timeZone: "Europe/Istanbul", day: "numeric", month: "short" }).format(new Date(iso));

/** Dekontu eksik bir maç: kişiye ulaşma bağlantıları, e-posta hatırlatması, admin adına yükleme. */
export default function MissingReceiptRow({ item }: { item: MissingReceipt }) {
  const { pending, result, run } = useAdminAction();
  const when = `${dateLong(item.date)}, ${sessionRange(item.time)}`;

  return (
    <li className="space-y-2 px-4 py-3">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="font-bold">
            {item.name} <span className="font-normal text-chalk-2">· {item.playerCount} kişi</span>
          </p>
          <p className="text-sm">{when}</p>
          <ContactLinks
            email={item.email}
            phone={item.phone}
            whatsappText={`Merhaba ${item.name}, ${when} halı saha maçının dekontunu siteye yükleyebilir misin?`}
          />
          <p className="mt-1 text-xs text-chalk-3">
            {item.reminders === 0
              ? "Henüz hatırlatma gönderilmedi."
              : `${item.reminders} hatırlatma gitti${item.remindedAt ? `, sonuncusu ${shortDate(item.remindedAt)}` : ""}.`}
          </p>
        </div>
        <div className="flex flex-wrap items-start justify-end gap-2">
          <Button small variant="secondary" disabled={pending} onClick={() => run(() => remindReceipt({ bookingId: item.bookingId }))}>
            E-postayla hatırlat
          </Button>
          <ReceiptUpload bookingId={item.bookingId} />
        </div>
      </div>
      {result && (
        <p role={result.ok ? "status" : "alert"} className={`text-sm ${result.ok ? "text-turf" : "text-card"}`}>
          {result.text}
        </p>
      )}
    </li>
  );
}
