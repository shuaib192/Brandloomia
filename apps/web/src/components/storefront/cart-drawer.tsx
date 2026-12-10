"use client";

import { useEffect } from "react";
import { Minus, Plus, ShoppingBag, Trash2, X } from "lucide-react";
import { ngn } from "@/lib/mock";

export interface CartItem {
  id: string;
  name: string;
  price: number;
  qty: number;
  color: string;
}

export interface CartTheme {
  bg: string;
  text: string;
  muted: string;
  border: string;
  card: string;
}

export function CartDrawer({
  open,
  onClose,
  items,
  theme,
  accent,
  radius,
  onInc,
  onDec,
  onRemove,
  onCheckout,
}: {
  open: boolean;
  onClose: () => void;
  items: CartItem[];
  theme: CartTheme;
  accent: string;
  radius: number;
  onInc: (id: string) => void;
  onDec: (id: string) => void;
  onRemove: (id: string) => void;
  onCheckout: () => void;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = previous;
    };
  }, [open, onClose]);

  if (!open) return null;

  const subtotal = items.reduce((sum, i) => sum + i.price * i.qty, 0);

  return (
    <div className="fixed inset-0 z-50">
      <div className="absolute inset-0 bg-black/50 backdrop-blur-sm" onClick={onClose} />
      <aside
        role="dialog"
        aria-modal="true"
        aria-label="Shopping cart"
        className="absolute right-0 top-0 flex h-full w-full max-w-sm flex-col shadow-2xl"
        style={{ background: theme.bg, color: theme.text, borderLeft: `1px solid ${theme.border}` }}
      >
        <div
          className="flex items-center justify-between border-b px-4 py-3"
          style={{ borderColor: theme.border }}
        >
          <span className="flex items-center gap-2 text-sm font-semibold">
            <ShoppingBag className="h-4 w-4" /> Your cart
          </span>
          <button
            onClick={onClose}
            aria-label="Close cart"
            className="grid h-8 w-8 place-items-center rounded-lg transition-opacity hover:opacity-70"
            style={{ color: theme.muted }}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4">
          {items.length === 0 ? (
            <div className="mt-10 text-center">
              <p className="text-sm" style={{ color: theme.muted }}>
                Your cart is empty.
              </p>
              <a
                href="#products"
                onClick={onClose}
                className="mt-4 inline-flex rounded-full border px-4 py-2 text-sm"
                style={{ borderColor: theme.border, color: theme.text }}
              >
                Continue shopping
              </a>
            </div>
          ) : (
            <div className="space-y-3">
              {items.map((i) => (
                <div
                  key={i.id}
                  className="flex gap-3 rounded-xl border p-2.5"
                  style={{ borderColor: theme.border, background: theme.card }}
                >
                  <div className="h-12 w-12 shrink-0 rounded-lg" style={{ background: i.color }} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{i.name}</p>
                    <p className="text-xs" style={{ color: theme.muted }}>
                      {ngn(i.price)}
                    </p>
                    <div className="mt-1.5 flex items-center gap-2">
                      <button
                        onClick={() => onDec(i.id)}
                        aria-label={`Decrease ${i.name}`}
                        className="grid h-6 w-6 place-items-center rounded-md border transition-opacity hover:opacity-70"
                        style={{ borderColor: theme.border }}
                      >
                        <Minus className="h-3 w-3" />
                      </button>
                      <span className="w-5 text-center text-xs">{i.qty}</span>
                      <button
                        onClick={() => onInc(i.id)}
                        aria-label={`Increase ${i.name}`}
                        className="grid h-6 w-6 place-items-center rounded-md border transition-opacity hover:opacity-70"
                        style={{ borderColor: theme.border }}
                      >
                        <Plus className="h-3 w-3" />
                      </button>
                    </div>
                  </div>
                  <div className="flex flex-col items-end justify-between">
                    <span className="text-sm font-medium">{ngn(i.price * i.qty)}</span>
                    <button
                      onClick={() => onRemove(i.id)}
                      aria-label={`Remove ${i.name}`}
                      className="transition-opacity hover:opacity-70"
                      style={{ color: theme.muted }}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="border-t p-4" style={{ borderColor: theme.border }}>
          <div className="flex items-center justify-between text-sm">
            <span style={{ color: theme.muted }}>Subtotal</span>
            <span className="text-base font-semibold">{ngn(subtotal)}</span>
          </div>
          <button
            onClick={onCheckout}
            disabled={items.length === 0}
            className="mt-3 w-full px-4 py-2.5 text-sm font-medium text-white disabled:opacity-40"
            style={{ background: accent, borderRadius: radius }}
          >
            Checkout
          </button>
          <p className="mt-2 text-center text-[11px]" style={{ color: theme.muted }}>
            Demo checkout — no payment is taken.
          </p>
        </div>
      </aside>
    </div>
  );
}
