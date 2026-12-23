"use client";

import { useState, type FormEvent } from "react";
import type { SendContactMessageInput } from "@brandloomia/shared";
import { apiFetch, errorMessage } from "@/lib/api";

const field =
  "mt-2 w-full rounded-xl border border-neutral-300 bg-white px-4 py-3 text-base text-neutral-900 outline-none transition focus:border-(--p) focus:ring-2 focus:ring-(--p)/25 in-data-[template=creative]:rounded-none";

/** In the editor's preview the form shows but doesn't send. */
export function ContactForm({ preview }: { preview: boolean }) {
  const [state, setState] = useState<"idle" | "sending" | "sent">("idle");
  const [problem, setProblem] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const value = (name: string) => String(form.get(name) ?? "").trim();
    if (preview) return setProblem("This is a preview. The form works on your published website.");
    setState("sending");
    setProblem("");
    const body: SendContactMessageInput = {
      name: value("name"),
      email: value("email"),
      phone: value("phone") || undefined,
      message: value("message"),
      website: value("website") || undefined,
    };
    try {
      await apiFetch("/storefront/contact-messages", { method: "POST", body });
      setState("sent");
    } catch (error) {
      setProblem(errorMessage(error));
      setState("idle");
    }
  }

  if (state === "sent") {
    return (
      <p role="status" className="max-w-2xl rounded-2xl bg-neutral-100 p-7 text-lg font-medium">
        Thank you. Your message has been sent.
      </p>
    );
  }

  return (
    <form onSubmit={(event) => void submit(event)} className="max-w-2xl space-y-5">
      <div className="grid gap-5 sm:grid-cols-2">
        <label className="block text-sm font-medium">
          Your name
          <input name="name" required maxLength={100} autoComplete="name" className={field} />
        </label>
        <label className="block text-sm font-medium">
          Email
          <input name="email" type="email" required maxLength={254} autoComplete="email" className={field} />
        </label>
      </div>
      <label className="block text-sm font-medium">
        Phone (optional)
        <input name="phone" type="tel" maxLength={30} autoComplete="tel" className={field} />
      </label>
      <label className="block text-sm font-medium">
        Message
        <textarea name="message" required minLength={2} maxLength={3000} rows={5} className={field} />
      </label>
      <label aria-hidden className="absolute -left-[9999px]">
        Leave this empty
        <input name="website" tabIndex={-1} autoComplete="off" />
      </label>
      {problem ? <p role="alert" className="text-sm font-medium text-red-700">{problem}</p> : null}
      <button
        type="submit"
        disabled={state === "sending"}
        className="inline-flex min-h-12 items-center rounded-full bg-(--p) px-7 font-semibold text-(--on-p) transition hover:opacity-90 disabled:opacity-60 in-data-[template=creative]:rounded-none"
      >
        {state === "sending" ? "Sending…" : "Send message"}
      </button>
    </form>
  );
}
