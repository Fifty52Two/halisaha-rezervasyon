"use server";

import { createClient } from "@/lib/supabase/server";
import { deletePushSubscription, savePushSubscription } from "@/lib/data/member";
import { errorCode } from "@/lib/data/rpc";
import { messageFor } from "@/lib/errors";
import { pushSubscriptionSchema } from "@/lib/validation";
import type { ActionResult } from "@/types";

/** Bu tarayıcının bildirim aboneliğini oturumdaki kullanıcıya kaydeder. */
export async function subscribePush(input: unknown): Promise<ActionResult> {
  const parsed = pushSubscriptionSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: messageFor("invalid_subscription") };
  try {
    await savePushSubscription(await createClient(), {
      endpoint: parsed.data.endpoint,
      p256dh: parsed.data.keys.p256dh,
      auth: parsed.data.keys.auth,
    });
    return { ok: true, message: "Bildirimler bu cihazda açık." };
  } catch (err) {
    return { ok: false, error: messageFor(errorCode(err)) };
  }
}

export async function unsubscribePush(input: { endpoint: string }): Promise<ActionResult> {
  const endpoint = pushSubscriptionSchema.shape.endpoint.safeParse(input.endpoint);
  if (!endpoint.success) return { ok: false, error: messageFor("invalid_input") };
  try {
    await deletePushSubscription(await createClient(), endpoint.data);
    return { ok: true, message: "Bildirimler bu cihazda kapatıldı." };
  } catch (err) {
    return { ok: false, error: messageFor(errorCode(err)) };
  }
}
