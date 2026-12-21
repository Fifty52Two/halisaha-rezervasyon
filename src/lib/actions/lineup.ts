"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { saveLineupRpc } from "@/lib/data/member";
import { errorCode } from "@/lib/data/rpc";
import { messageFor } from "@/lib/errors";
import { lineupSchema, type Lineup } from "@/lib/lineup";
import { uuidSchema } from "@/lib/validation";
import type { ActionResult } from "@/types";

export async function saveLineup(input: { bookingId: string; lineup: Lineup }): Promise<ActionResult> {
  const bookingId = uuidSchema.safeParse(input.bookingId);
  const lineup = lineupSchema.safeParse(input.lineup);
  if (!bookingId.success || !lineup.success) return { ok: false, error: messageFor("invalid_lineup") };

  try {
    const supabase = await createClient();
    await saveLineupRpc(supabase, bookingId.data, lineup.data);
    revalidatePath(`/dizilis/${bookingId.data}`);
    return { ok: true, message: "Diziliş kaydedildi." };
  } catch (err) {
    return { ok: false, error: messageFor(errorCode(err)) };
  }
}
