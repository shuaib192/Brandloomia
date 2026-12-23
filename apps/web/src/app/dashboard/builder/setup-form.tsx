"use client";

import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui";

const fields = [
  { key: "business", label: "Business name", placeholder: "Kigs Foods", required: true, max: 80 },
  { key: "sells", label: "What do you sell or do?", placeholder: "Jollof rice, soups and small chops", required: true, max: 250 },
  { key: "location", label: "Where are you?", placeholder: "Lapai, Niger State", required: false, max: 120 },
  { key: "phone", label: "Phone or WhatsApp", placeholder: "0801 234 5678", required: false, max: 30 },
  { key: "hours", label: "Opening hours", placeholder: "Mon to Sat, 9am to 8pm", required: false, max: 80 },
] as const;

type Answers = Record<(typeof fields)[number]["key"], string>;

/** Turns a few plain answers into one request, so a new owner never has to write a prompt. */
function request({ business, sells, location, phone, hours }: Answers): string {
  return [
    `Build my website. My business is ${business}. We offer: ${sells}.`,
    location && `We are at ${location}.`,
    phone && `Our phone and WhatsApp number is ${phone}; add it to the contact details.`,
    hours && `We open ${hours}.`,
    "Do not invent prices, hours, addresses or delivery promises I did not give you.",
  ]
    .filter(Boolean)
    .join(" ");
}

export function SetupForm({ name, disabled, onSubmit }: { name: string; disabled: boolean; onSubmit: (message: string) => void }) {
  const [answers, setAnswers] = useState<Answers>({ business: name, sells: "", location: "", phone: "", hours: "" });

  function submit(event: FormEvent) {
    event.preventDefault();
    if (answers.business.trim() && answers.sells.trim()) onSubmit(request(answers));
  }

  return (
    <form onSubmit={submit} className="space-y-2 rounded-2xl border border-white/[0.08] bg-white/[0.03] p-4 text-left">
      <p className="text-sm font-semibold text-fg">Tell me about your business and I&apos;ll build your site</p>
      {fields.map((field) => (
        <label key={field.key} className="block text-xs text-muted">
          {field.label}
          {field.required ? "" : " (optional)"}
          <input
            value={answers[field.key]}
            onChange={(e) => setAnswers((prev) => ({ ...prev, [field.key]: e.target.value }))}
            required={field.required}
            maxLength={field.max}
            placeholder={field.placeholder}
            className="mt-1 h-9 w-full rounded-lg border border-white/[0.08] bg-white/[0.03] px-3 text-sm text-fg placeholder:text-faint focus:border-white/20 focus:outline-none focus:ring-2 focus:ring-brand/30"
          />
        </label>
      ))}
      <Button type="submit" size="sm" className="w-full" disabled={disabled}>
        Build my website
      </Button>
    </form>
  );
}
