"use client";

import Link from "next/link";
import { useState } from "react";
import { ArrowLeft, CheckCircle2, Mail, Package, Truck } from "lucide-react";
import { Button } from "@/components/ui";
import { Avatar, PageHeader, Panel, StatusPill } from "@/components/dashboard/ui";
import { toast } from "@/components/toast";
import { ngn, type Order, type OrderStatus } from "@/lib/mock";

const steps = ["Placed", "Paid", "Packed", "Delivered"];

export function OrderDetail({ order }: { order: Order }) {
  const [status, setStatus] = useState<OrderStatus>(order.status);

  const reached = status === "paid" ? 2 : status === "refunded" || status === "failed" ? 1 : 1;
  const items = [
    { name: "Sourdough Loaf", qty: 1, price: 2500 },
    { name: "Butter Croissant", qty: 2, price: 1800 },
    { name: "Chocolate Tart", qty: 1, price: 2500 },
  ].slice(0, Math.max(1, order.items));

  return (
    <div className="space-y-5">
      <Link href="/dashboard/orders" className="inline-flex items-center gap-1.5 text-xs font-medium text-muted transition-colors hover:text-fg">
        <ArrowLeft className="h-3.5 w-3.5" /> Back to orders
      </Link>

      <PageHeader title={`Order ${order.id}`} description={order.date}>
        <span className="mr-1">
          <StatusPill status={status} />
        </span>
        {status === "pending" ? (
          <Button size="sm" onClick={() => { setStatus("paid"); toast("Order marked as paid", "success"); }}>
            <CheckCircle2 className="h-4 w-4" /> Mark as paid
          </Button>
        ) : null}
        {status === "paid" ? (
          <Button size="sm" variant="outline" className="border-brand/40 text-brand hover:bg-brand/10" onClick={() => { setStatus("refunded"); toast("Order refunded", "info"); }}>
            Refund
          </Button>
        ) : null}
      </PageHeader>

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <Panel title="Fulfilment" description="Track this order through delivery">
            <ol className="grid grid-cols-4 gap-2">
              {steps.map((s, i) => (
                <li key={s} className="text-center">
                  <div className={`mx-auto grid h-8 w-8 place-items-center rounded-full ${i < reached ? "bg-lime/15 text-lime" : "bg-white/5 text-faint"}`}>
                    {i < reached ? <CheckCircle2 className="h-4 w-4" /> : <Package className="h-4 w-4" />}
                  </div>
                  <p className={`mt-1.5 text-[11px] ${i < reached ? "text-fg" : "text-faint"}`}>{s}</p>
                </li>
              ))}
            </ol>
            <div className="mt-4 flex items-center gap-2 rounded-lg border border-white/[0.06] bg-white/[0.02] p-3 text-xs text-muted">
              <Truck className="h-4 w-4 text-faint" />
              Estimated delivery: 1–2 business days after dispatch.
            </div>
          </Panel>

          <Panel title="Items" description={`${items.length} products`}>
            <ul className="divide-y divide-white/[0.06]">
              {items.map((it) => (
                <li key={it.name} className="flex items-center justify-between py-2.5 text-sm">
                  <div>
                    <p className="text-fg">{it.name}</p>
                    <p className="text-xs text-faint">Qty {it.qty}</p>
                  </div>
                  <span className="text-fg">{ngn(it.price * it.qty)}</span>
                </li>
              ))}
            </ul>
            <div className="mt-3 flex items-center justify-between border-t border-white/[0.06] pt-3 text-sm">
              <span className="text-muted">Total</span>
              <span className="text-base font-semibold text-fg">{ngn(order.amount)}</span>
            </div>
          </Panel>
        </div>

        <div className="space-y-4">
          <Panel title="Customer">
            <div className="flex items-center gap-3">
              <Avatar name={order.customer} />
              <div className="min-w-0">
                <p className="truncate text-sm font-medium text-fg">{order.customer}</p>
                <p className="truncate text-xs text-faint">{order.email}</p>
              </div>
            </div>
            <div className="mt-3 flex gap-2">
              <Button variant="secondary" size="sm" className="flex-1" onClick={() => toast(`Emailing ${order.email}`, "info")}>
                <Mail className="h-3.5 w-3.5" /> Email
              </Button>
              <Button variant="ghost" size="sm" className="flex-1" href="/dashboard/customers">
                Profile
              </Button>
            </div>
          </Panel>

          <Panel title="Payment" description="Paystack">
            <div className="space-y-2 text-sm">
              <div className="flex items-center justify-between">
                <span className="text-muted">Subtotal</span>
                <span className="text-fg">{ngn(order.amount)}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-muted">Shipping</span>
                <span className="text-fg">{ngn(1500)}</span>
              </div>
              <div className="flex items-center justify-between border-t border-white/[0.06] pt-2 font-medium">
                <span className="text-fg">Paid</span>
                <span className="text-fg">{ngn(order.amount + 1500)}</span>
              </div>
            </div>
          </Panel>
        </div>
      </div>
    </div>
  );
}
