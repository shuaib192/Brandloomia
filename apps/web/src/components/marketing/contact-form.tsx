"use client";

import { useState } from "react";
import { Send } from "lucide-react";
import { Button } from "@/components/ui";
import { toast } from "@/components/toast";

const input =
  "h-10 w-full rounded-lg border border-white/[0.08] bg-white/[0.03] px-3 text-sm text-fg placeholder:text-faint focus:border-white/20 focus:outline-none focus:ring-2 focus:ring-brand/30";

export function ContactForm() {
  const [sending, setSending] = useState(false);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    setSending(true);
    await new Promise((resolve) => setTimeout(resolve, 700));
    setSending(false);
    form.reset();
    toast("Message sent — we'll reply within a few hours.", "success");
  }

  return (
    <form
      onSubmit={onSubmit}
      className="rounded-2xl border border-white/[0.08] bg-surface/50 p-5 sm:p-6"
    >
      <h2 className="text-lg font-semibold tracking-tight text-fg">Send us a message</h2>
      <p className="mt-1 text-sm text-muted">Tell us what you need and we’ll get back to you.</p>

      <div className="mt-5 grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <label htmlFor="cf-name" className="text-sm font-medium text-fg/90">
            Your name
          </label>
          <input id="cf-name" required className={input} placeholder="Ada Obi" />
        </div>
        <div className="space-y-1.5">
          <label htmlFor="cf-email" className="text-sm font-medium text-fg/90">
            Email
          </label>
          <input id="cf-email" type="email" required className={input} placeholder="you@business.com" />
        </div>
        <div className="space-y-1.5 sm:col-span-2">
          <label htmlFor="cf-topic" className="text-sm font-medium text-fg/90">
            Topic
          </label>
          <select id="cf-topic" className={input} defaultValue="support">
            <option value="support">Support</option>
            <option value="sales">Sales & migrations</option>
            <option value="press">Press & partnerships</option>
            <option value="developers">Developers & API</option>
          </select>
        </div>
        <div className="space-y-1.5 sm:col-span-2">
          <label htmlFor="cf-message" className="text-sm font-medium text-fg/90">
            Message
          </label>
          <textarea
            id="cf-message"
            required
            placeholder="How can we help?"
            className="min-h-[120px] w-full rounded-lg border border-white/[0.08] bg-white/[0.03] px-3 py-2 text-sm text-fg placeholder:text-faint focus:border-white/20 focus:outline-none focus:ring-2 focus:ring-brand/30"
          />
        </div>
      </div>

      <div className="mt-5 flex justify-end">
        <Button type="submit" disabled={sending}>
          {sending ? "Sending…" : "Send message"}
          {!sending && <Send className="h-4 w-4" />}
        </Button>
      </div>
    </form>
  );
}
