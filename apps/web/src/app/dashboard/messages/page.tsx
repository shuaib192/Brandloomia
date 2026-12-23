"use client";

import { useEffect, useState } from "react";
import { Loader2, Mail, Trash2 } from "lucide-react";
import type { ContactMessageList, ContactMessageResponse } from "@brandloomia/shared";
import { PageHeader } from "@/components/dashboard/ui";
import { toast } from "@/components/toast";
import { Button } from "@/components/ui";
import { apiFetch, errorMessage } from "@/lib/api";
import { cn } from "@/lib/utils";

const when = (iso: string) => new Date(iso).toLocaleString("en-NG", { dateStyle: "medium", timeStyle: "short" });

export default function MessagesPage() {
  const [items, setItems] = useState<ContactMessageResponse[] | null>(null);
  const [cursor, setCursor] = useState<string | null>(null);
  const [problem, setProblem] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    apiFetch<ContactMessageList>("/contact-messages", { signal: controller.signal })
      .then((page) => {
        setItems(page.items);
        setCursor(page.nextCursor);
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) setProblem(errorMessage(error));
      });
    return () => controller.abort();
  }, []);

  async function more() {
    setBusy(true);
    try {
      const page = await apiFetch<ContactMessageList>(`/contact-messages?cursor=${cursor}`);
      setItems((now) => [...(now ?? []), ...page.items]);
      setCursor(page.nextCursor);
    } catch (error) {
      toast(errorMessage(error), "error");
    } finally {
      setBusy(false);
    }
  }

  async function show(message: ContactMessageResponse) {
    setOpen((now) => (now === message.id ? null : message.id));
    if (message.status !== "new") return;
    try {
      const saved = await apiFetch<ContactMessageResponse>(`/contact-messages/${message.id}`, { method: "PATCH", body: { status: "read" } });
      setItems((now) => now?.map((item) => (item.id === saved.id ? saved : item)) ?? null);
    } catch {
      // It simply stays marked as new.
    }
  }

  async function remove(message: ContactMessageResponse) {
    if (!window.confirm(`Delete the message from ${message.name}? You can't get it back.`)) return;
    try {
      await apiFetch(`/contact-messages/${message.id}`, { method: "DELETE" });
      setItems((now) => now?.filter((item) => item.id !== message.id) ?? null);
      toast("Message deleted");
    } catch (error) {
      toast(errorMessage(error), "error");
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader title="Messages" description="What people send from the contact form on your website." />
      {problem ? (
        <p role="alert" className="text-sm text-red-300">{problem}</p>
      ) : !items ? (
        <p className="flex items-center gap-2 text-sm text-muted"><Loader2 className="h-4 w-4 animate-spin" /> Loading…</p>
      ) : items.length === 0 ? (
        <div className="rounded-2xl border border-white/[0.08] bg-surface/60 px-6 py-16 text-center">
          <Mail className="mx-auto h-6 w-6 text-brand-2" />
          <h2 className="mt-4 text-lg font-semibold text-fg">No messages yet</h2>
          <p className="mt-1 text-sm text-muted">When someone fills in your contact form, you&apos;ll see it here and get an email.</p>
        </div>
      ) : (
        <ul className="divide-y divide-white/[0.06] overflow-hidden rounded-2xl border border-white/[0.08] bg-surface/60">
          {items.map((message) => (
            <li key={message.id}>
              <button type="button" aria-expanded={open === message.id} onClick={() => void show(message)} className="flex w-full items-center gap-3 px-5 py-4 text-left hover:bg-white/[0.03]">
                <span aria-hidden className={cn("h-2 w-2 shrink-0 rounded-full", message.status === "new" ? "bg-brand" : "bg-transparent")} />
                <span className="min-w-0 flex-1">
                  <span className={cn("block truncate text-sm text-fg", message.status === "new" && "font-semibold")}>
                    {message.name}
                    {message.status === "new" ? <span className="sr-only"> (new)</span> : null}
                  </span>
                  <span className="block truncate text-xs text-muted">{message.message}</span>
                </span>
                <time dateTime={message.createdAt} className="shrink-0 text-xs text-faint">{when(message.createdAt)}</time>
              </button>
              {open === message.id ? (
                <div className="space-y-4 px-5 pb-5 pl-10">
                  <p className="whitespace-pre-wrap break-words text-sm leading-relaxed text-fg">{message.message}</p>
                  <p className="text-xs text-muted">
                    <a className="underline underline-offset-4" href={`mailto:${message.email}`}>{message.email}</a>
                    {message.phone ? <> · <a className="underline underline-offset-4" href={`tel:${message.phone}`}>{message.phone}</a></> : null}
                  </p>
                  <Button type="button" size="sm" variant="ghost" onClick={() => void remove(message)}>
                    <Trash2 className="h-3.5 w-3.5" /> Delete
                  </Button>
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      )}
      {cursor ? <Button type="button" size="sm" variant="secondary" disabled={busy} onClick={() => void more()}>Show more</Button> : null}
    </div>
  );
}
