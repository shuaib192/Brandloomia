"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { ArrowUp, Loader2, Monitor, Paperclip, Rocket, Smartphone } from "lucide-react";
import { Button } from "@/components/ui";
import { PageHeader } from "@/components/dashboard/ui";
import { useAuth } from "@/components/auth-provider";
import { toast } from "@/components/toast";
import { apiFetch, errorMessage } from "@/lib/api";
import { IMAGE_ACCEPT, uploadImage } from "@/lib/upload";
import { SetupForm } from "./setup-form";
import { cn } from "@/lib/utils";

interface Message {
  role: "user" | "assistant";
  content: string;
  memory?: string;
  undo?: { method: "PATCH" | "PUT" | "DELETE"; path: string; body?: unknown }[];
  undone?: boolean;
  changes?: string[];
  failed?: string[];
  confirm?: { label: string; method: "POST" | "DELETE"; path: string }[];
}

const suggestions = [
  "Rewrite my home page headline to sound warmer",
  "Change my main colour to deep green",
  "Add a FAQ section with three common questions",
  "Add a call to action at the bottom that links to Contact",
];

const KEEP = 30;

/** The chat is kept in this browser, one per business (the dashboard host is shared, so key by tenant). */
function restore(key: string): { messages: Message[]; images: { id: string; name: string }[] } {
  try {
    const saved = JSON.parse(window.localStorage.getItem(key) ?? "null") as { messages?: Message[]; images?: { id: string; name: string }[] } | null;
    // Old confirm buttons are dropped: the site may have moved on since they were offered.
    return { messages: (saved?.messages ?? []).map((message) => ({ ...message, confirm: undefined })), images: saved?.images ?? [] };
  } catch {
    return { messages: [], images: [] };
  }
}

export default function BuilderPage() {
  const { me, refresh } = useAuth();
  const [messages, setMessages] = useState<Message[]>([]);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [mobile, setMobile] = useState(false);
  const [images, setImages] = useState<{ id: string; name: string }[]>([]);
  const [uploading, setUploading] = useState(false);
  const [done, setDone] = useState<string[]>([]);
  const [storageKey, setStorageKey] = useState("");
  const tenant = me.tenants.find((item) => item.id === me.activeTenantId);
  const chatKey = `builder-chat:${me.user.id}:${tenant?.slug ?? ""}`;
  const frame = useRef<HTMLIFrameElement>(null);
  const page = useRef("");
  const end = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });

  // Desktop is drawn 1280px wide and scaled to fit, so the panel shows the real desktop layout.
  useEffect(() => {
    if (!stage.current) return;
    const observer = new ResizeObserver(([entry]) => setSize(entry.contentRect));
    observer.observe(stage.current);
    return () => observer.disconnect();
  }, []);
  const width = mobile ? 390 : 1280;
  const scale = size.width ? Math.min(1, size.width / width) : 1;

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      const next = (event.data as { previewPage?: unknown } | null)?.previewPage;
      if (event.origin === window.location.origin && typeof next === "string") page.current = next;
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, []);

  useEffect(() => {
    // Read after the first paint: the server can't see this browser's storage.
    const timer = setTimeout(() => {
      const saved = restore(chatKey);
      setMessages((now) => (now.length ? now : saved.messages));
      setImages((now) => (now.length ? now : saved.images));
      setStorageKey(chatKey);
    });
    return () => clearTimeout(timer);
  }, [chatKey]);

  useEffect(() => {
    if (!storageKey) return;
    try {
      window.localStorage.setItem(storageKey, JSON.stringify({ messages: messages.slice(-KEEP), images: images.slice(-6) }));
    } catch {
      // Private browsing or a full store: the chat simply isn't kept.
    }
  }, [storageKey, messages, images]);

  useEffect(() => {
    // The empty screen starts at the top, where the setup form is.
    if (messages.length || busy) end.current?.scrollIntoView({ block: "nearest" });
  }, [messages, busy]);

  async function send(text: string) {
    const message = text.trim();
    if (!message || busy) return;
    const history = messages.map(({ role, content, memory }) => ({ role, content: memory ?? content }));
    setMessages((prev) => [...prev, { role: "user", content: message }]);
    setDraft("");
    setBusy(true);
    try {
      const res = await fetch("/dashboard/ai", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message, history, page: page.current, images }),
      });
      const body = (await res.json()) as { reply?: string; changes?: string[]; failed?: string[]; error?: { message: string }; memory?: string; confirm?: Message["confirm"]; undo?: Message["undo"] };
      setMessages((prev) => [
        ...prev,
        { role: "assistant", content: body.error?.message ?? body.reply ?? "Done.", changes: body.changes, failed: body.failed, confirm: body.confirm, memory: body.memory, undo: body.undo },
      ]);
      if (body.changes?.length) redraw();
    } catch {
      setMessages((prev) => [...prev, { role: "assistant", content: "Can't reach the server. Check your connection and try again." }]);
    } finally {
      setBusy(false);
    }
  }

  function redraw() {
    // The workspace label shows the website name, which a message can change.
    refresh().catch(() => {});
    frame.current?.contentWindow?.postMessage("preview:reload", window.location.origin);
  }

  async function attach(file: File | undefined) {
    if (!file) return;
    setUploading(true);
    try {
      const asset = await uploadImage(file);
      setImages((prev) => [...prev, { id: asset.id, name: file.name }]);
      toast("Picture added. Now say where to put it.");
    } catch (err) {
      toast(err instanceof Error ? err.message : errorMessage(err), "error");
    } finally {
      setUploading(false);
    }
  }

  /** Runs a risky step, as the user, only when they press its button. */
  async function approve(key: string, step: NonNullable<Message["confirm"]>[number]) {
    setDone((prev) => [...prev, key]);
    try {
      await apiFetch(step.path, { method: step.method, ...(step.path === "/site/publish" ? { body: { note: null } } : {}) });
      toast("Done");
      redraw();
    } catch (err) {
      setDone((prev) => prev.filter((item) => item !== key));
      toast(errorMessage(err), "error");
    }
  }

  async function undo(index: number) {
    const steps = messages[index]?.undo ?? [];
    setBusy(true);
    let failures = 0;
    for (const step of steps) {
      try {
        await apiFetch(step.path, { method: step.method, ...(step.body === undefined ? {} : { body: step.body }) });
      } catch {
        failures++;
      }
    }
    setMessages((prev) => prev.map((item, i) => (i === index ? { ...item, undone: true, memory: `${item.content} [the user undid this]` } : item)));
    toast(failures ? "Some changes couldn't be undone" : "Undone", failures ? "error" : "success");
    redraw();
    setBusy(false);
  }

  async function publish() {
    setPublishing(true);
    try {
      await apiFetch("/site/publish", { method: "POST", body: { note: null } });
      toast("Your site is live");
    } catch (err) {
      toast(errorMessage(err), "error");
    } finally {
      setPublishing(false);
    }
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    void send(draft);
  }

  return (
    <div className="space-y-4">
      <PageHeader title="AI builder" description="Say what you want changed. Nothing goes live until you publish.">
        <Button type="button" size="sm" onClick={() => void publish()} disabled={publishing || busy}>
          {publishing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Rocket className="h-3.5 w-3.5" />}
          Publish
        </Button>
      </PageHeader>

      <div className="grid gap-4 lg:h-[calc(100vh-15rem)] lg:min-h-[440px] lg:grid-cols-[380px_1fr]">
        <section aria-label="Chat" className="flex h-[70vh] min-h-0 flex-col rounded-2xl border border-white/[0.08] bg-surface/60 lg:h-auto">
          <div className="flex-1 space-y-3 overflow-y-auto p-4" aria-live="polite">
            {messages.length === 0 ? (
              <div className="space-y-3 text-center">
                <SetupForm name={tenant?.name ?? ""} disabled={busy} onSubmit={(message) => void send(message)} />
                <p className="pt-1 text-sm text-muted">Or just say what to change</p>
                <div className="flex flex-col gap-2">
                  {suggestions.map((suggestion) => (
                    <button
                      key={suggestion}
                      type="button"
                      onClick={() => void send(suggestion)}
                      className="rounded-xl border border-white/[0.08] px-3 py-2 text-left text-xs text-muted transition-colors hover:border-white/20 hover:text-fg"
                    >
                      {suggestion}
                    </button>
                  ))}
                </div>
              </div>
            ) : null}
            {messages.map((message, index) => (
              <div key={index} className={cn("max-w-[90%] rounded-2xl px-3.5 py-2.5 text-sm", message.role === "user" ? "ml-auto bg-brand/20 text-fg" : "bg-white/[0.05] text-fg")}>
                <p className="whitespace-pre-wrap">{message.content}</p>
                {message.changes?.map((change, i) => (
                  <p key={i} className="mt-1 text-xs text-lime">✓ {change}</p>
                ))}
                {message.failed?.map((problem, i) => (
                  <p key={i} className="mt-1 text-xs text-red-300">✕ {problem}</p>
                ))}
                {message.undo?.length && index === messages.findLastIndex((item) => item.undo?.length) ? (
                  <Button type="button" size="sm" variant="ghost" className="mt-2" disabled={busy || message.undone} onClick={() => void undo(index)}>
                    {message.undone ? "Undone" : "Undo"}
                  </Button>
                ) : null}
                {message.confirm?.map((step, i) => (
                  <Button
                    key={i}
                    type="button"
                    size="sm"
                    variant="secondary"
                    className="mt-2 mr-2"
                    disabled={done.includes(`${index}-${i}`)}
                    onClick={() => void approve(`${index}-${i}`, step)}
                  >
                    {done.includes(`${index}-${i}`) ? "Done: " : "Confirm: "}
                    {step.label}
                  </Button>
                ))}
              </div>
            ))}
            {busy ? (
              <p className="flex items-center gap-2 text-xs text-muted">
                <Loader2 className="h-3.5 w-3.5 animate-spin" /> Working on it…
              </p>
            ) : null}
            <div ref={end} />
          </div>
          {messages.length > 0 ? (
            <button type="button" className="self-end px-4 pb-1 text-xs text-faint hover:text-fg" disabled={busy} onClick={() => { setMessages([]); setImages([]); }}>
              Clear chat
            </button>
          ) : null}
          {images.length > 0 ? (
            <p className="truncate border-t border-white/[0.06] px-4 pt-2 text-xs text-muted">Pictures: {images.map((image) => image.name).join(", ")}</p>
          ) : null}
          <form onSubmit={submit} className="flex gap-2 border-t border-white/[0.06] p-3">
            <label
              className="grid h-11 w-11 shrink-0 cursor-pointer place-items-center rounded-full border border-white/10 text-muted transition-colors hover:text-fg focus-within:ring-2 focus-within:ring-brand/60"
              title="Attach a picture"
            >
              {uploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Paperclip className="h-4 w-4" />}
              <input
                type="file"
                aria-label="Attach a picture"
                accept={IMAGE_ACCEPT}
                disabled={uploading}
                className="sr-only"
                onChange={(e) => {
                  void attach(e.target.files?.[0]);
                  e.target.value = "";
                }}
              />
            </label>
            <input
              aria-label="Your request"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              maxLength={1000}
              placeholder="e.g. add a section about our delivery"
              className="h-11 min-w-0 flex-1 rounded-full border border-white/[0.08] bg-white/[0.03] px-4 text-sm text-fg placeholder:text-faint focus:border-white/20 focus:outline-none focus:ring-2 focus:ring-brand/30"
            />
            <Button type="submit" aria-label="Send" className="w-11 px-0" disabled={busy || !draft.trim()}>
              <ArrowUp className="h-4 w-4" />
            </Button>
          </form>
        </section>

        <section aria-label="Preview" className="flex h-[70vh] min-h-0 flex-col overflow-hidden rounded-2xl border border-white/[0.08] bg-surface/60 lg:h-auto">
          <div className="flex justify-end gap-1 border-b border-white/[0.06] p-2">
            {[
              { label: "Desktop", value: false, Icon: Monitor },
              { label: "Phone", value: true, Icon: Smartphone },
            ].map(({ label, value, Icon }) => (
              <button
                key={label}
                type="button"
                aria-label={`${label} preview`}
                aria-pressed={mobile === value}
                onClick={() => setMobile(value)}
                className={cn("rounded-lg p-2", mobile === value ? "bg-white/10 text-fg" : "text-faint hover:text-fg")}
              >
                <Icon className="h-4 w-4" />
              </button>
            ))}
          </div>
          <div ref={stage} className="relative min-h-0 flex-1 overflow-hidden bg-black/30">
            <iframe
              ref={frame}
              src="/preview"
              title="Website preview"
              className="absolute top-0 origin-top-left bg-white"
              style={{ width, height: size.height / scale, left: Math.max(0, (size.width - width * scale) / 2), transform: `scale(${scale})` }}
            />
          </div>
        </section>
      </div>
    </div>
  );
}
