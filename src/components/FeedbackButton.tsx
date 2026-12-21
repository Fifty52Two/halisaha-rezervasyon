"use client";

import { useState, useTransition } from "react";
import { sendFeedback } from "@/lib/actions/feedback";
import { Button, Notice } from "@/components/ui";
import { ChatIcon } from "@/components/icons";

export default function FeedbackButton() {
  const [open, setOpen] = useState(false);
  const [message, setMessage] = useState("");
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, startTransition] = useTransition();

  function close() {
    setOpen(false);
    setResult(null);
  }

  function submit() {
    startTransition(async () => {
      const r = await sendFeedback({ message });
      if (r.ok) {
        setMessage("");
        setResult({ ok: true, text: r.message ?? "Mesajın iletildi." });
      } else {
        setResult({ ok: false, text: r.error });
      }
    });
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="Geri bildirim"
        className="grid h-10 w-10 place-items-center rounded-lg border border-line bg-pitch-700 text-sm font-semibold text-chalk hover:bg-pitch-800 sm:flex sm:h-auto sm:w-auto sm:px-3 sm:py-1.5"
      >
        <span className="sm:hidden">
          <ChatIcon />
        </span>
        <span className="hidden sm:inline">Geri bildirim</span>
      </button>
      {open && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="feedback-title"
          className="fixed inset-0 z-50 grid place-items-end bg-overlay backdrop-blur-[6px] p-4 sm:place-items-center"
          onClick={close}
        >
          <div
            className="w-full max-w-md space-y-3 rounded-2xl bg-pitch-900 p-5 text-chalk ring-1 ring-line"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 id="feedback-title" className="font-display text-2xl font-semibold">
              Geri bildirim gönder
            </h2>
            <p className="text-sm text-chalk-2">Hata, öneri ya da şikâyetini yaz; yönetime e-postayla iletilir.</p>
            <label htmlFor="feedback-message" className="sr-only">
              Mesaj
            </label>
            <textarea
              id="feedback-message"
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              maxLength={2000}
              rows={5}
              className="w-full rounded-xl border border-line-strong bg-pitch-800 p-3 text-chalk focus:border-turf focus:outline-none"
            />
            {result && <Notice tone={result.ok ? "success" : "error"}>{result.text}</Notice>}
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={close}>
                Kapat
              </Button>
              <Button onClick={submit} disabled={pending || message.trim().length === 0}>
                {pending ? "Gönderiliyor…" : "Gönder"}
              </Button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
