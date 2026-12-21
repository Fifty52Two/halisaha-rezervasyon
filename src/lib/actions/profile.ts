"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { updateMyName, updateMyPhone } from "@/lib/data/member";
import { errorCode } from "@/lib/data/rpc";
import { messageFor } from "@/lib/errors";
import { nameSchema, phoneSchema } from "@/lib/validation";
import type { ActionResult } from "@/types";

export async function changeName(input: { name: string }): Promise<ActionResult> {
  const name = nameSchema.safeParse(input.name);
  if (!name.success) return { ok: false, error: messageFor("invalid_name") };
  try {
    const supabase = await createClient();
    await updateMyName(supabase, name.data);
    revalidatePath("/", "layout");
    return { ok: true, message: "İsmin güncellendi." };
  } catch (err) {
    return { ok: false, error: messageFor(errorCode(err)) };
  }
}

/** Telefon numarası (zorunlu): yönetim dekont ve rezervasyon için ulaşabilsin diye. */
export async function changePhone(input: { phone: string }): Promise<ActionResult> {
  const phone = phoneSchema.safeParse(input.phone);
  if (!phone.success) return { ok: false, error: messageFor("invalid_phone") };
  if (!phone.data) return { ok: false, error: "Telefon numarası gerekli; rezervasyon için yönetimin sana ulaşabilmesi lazım." };
  try {
    const supabase = await createClient();
    await updateMyPhone(supabase, phone.data);
    revalidatePath("/", "layout");
    return { ok: true, message: "Telefon numaran kaydedildi." };
  } catch (err) {
    return { ok: false, error: messageFor(errorCode(err)) };
  }
}
