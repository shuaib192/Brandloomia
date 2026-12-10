"use client";

import { useEffect, useState } from "react";
import { CheckCircle2, Info, X, XCircle } from "lucide-react";

type ToastType = "success" | "info" | "error";

type ToastItem = { id: number; message: string; type: ToastType };

let counter = 0;
const listeners = new Set<(t: ToastItem) => void>();

export function toast(message: string, type: ToastType = "success") {
  const item: ToastItem = { id: ++counter, message, type };
  listeners.forEach((l) => l(item));
}

const icons = {
  success: <CheckCircle2 className="h-4 w-4 text-lime" />,
  info: <Info className="h-4 w-4 text-brand-2" />,
  error: <XCircle className="h-4 w-4 text-brand" />,
};

export function Toaster() {
  const [items, setItems] = useState<ToastItem[]>([]);

  useEffect(() => {
    const add = (t: ToastItem) => {
      setItems((prev) => [...prev, t]);
      window.setTimeout(() => {
        setItems((prev) => prev.filter((x) => x.id !== t.id));
      }, 3800);
    };
    listeners.add(add);
    return () => {
      listeners.delete(add);
    };
  }, []);

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-4 z-[100] flex flex-col items-center gap-2 px-4">
      {items.map((t) => (
        <div
          key={t.id}
          className="pointer-events-auto flex items-center gap-2.5 rounded-full border border-white/10 bg-[#1a130f]/95 px-4 py-2.5 text-sm text-fg shadow-[0_20px_50px_-20px_rgba(0,0,0,0.9)] backdrop-blur-xl"
          role="status"
        >
          {icons[t.type]}
          <span className="max-w-[70vw] truncate">{t.message}</span>
          <button
            onClick={() => setItems((prev) => prev.filter((x) => x.id !== t.id))}
            aria-label="Dismiss"
            className="ml-1 text-faint transition-colors hover:text-fg"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      ))}
    </div>
  );
}
