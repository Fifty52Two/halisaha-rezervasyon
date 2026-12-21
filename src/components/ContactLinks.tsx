import { formatPhone, whatsappLink } from "@/lib/phone";

/** Admin listelerinde üyeye ulaşma bağlantıları: e-posta, arama, WhatsApp. */
export default function ContactLinks({
  email,
  phone,
  whatsappText,
}: {
  email: string;
  phone: string | null;
  whatsappText?: string;
}) {
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
      <a href={`mailto:${email}`} className="truncate text-chalk-2 hover:text-turf hover:underline">
        {email}
      </a>
      {phone ? (
        <>
          <a href={`tel:${phone}`} className="font-semibold text-chalk hover:text-turf hover:underline">
            {formatPhone(phone)}
          </a>
          <a
            href={whatsappLink(phone, whatsappText)}
            target="_blank"
            rel="noopener noreferrer"
            className="font-semibold text-turf hover:underline"
          >
            WhatsApp
          </a>
        </>
      ) : (
        <span className="text-chalk-3">Telefon yok</span>
      )}
    </div>
  );
}
