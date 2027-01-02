import { timingSafeEqual } from "node:crypto";
import { purgeOldReceipts } from "@/lib/receipts";

export const dynamic = "force-dynamic";

/** Vercel her gece çağırır (vercel.json → schedules) ve CRON_SECRET'ı Authorization başlığında gönderir. */
function authorized(request: Request): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret || secret.length < 16) return false;
  const given = Buffer.from(request.headers.get("authorization") ?? "");
  const expected = Buffer.from(`Bearer ${secret}`);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

export async function GET(request: Request) {
  if (!authorized(request)) return new Response("Unauthorized", { status: 401 });
  try {
    const deleted = await purgeOldReceipts();
    console.info(`Dekont temizliği: ${deleted} dosya silindi.`);
    return Response.json({ deleted });
  } catch (err) {
    console.error("Dekont temizliği başarısız:", err instanceof Error ? err.message : err);
    return Response.json({ error: "failed" }, { status: 500 });
  }
}
