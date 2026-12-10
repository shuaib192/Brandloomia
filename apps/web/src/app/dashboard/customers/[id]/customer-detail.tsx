"use client";

import Link from "next/link";
import { useState } from "react";
import { ArrowLeft, Mail, Tag } from "lucide-react";
import { Button } from "@/components/ui";
import { Avatar, Panel, StatCard, StatusPill } from "@/components/dashboard/ui";
import { toast } from "@/components/toast";
import { ngn, orders, type Customer } from "@/lib/mock";

export function CustomerDetail({ customer }: { customer: Customer }) {
  const [note, setNote] = useState("");

  const history = orders.filter((o) => o.customer === customer.name).slice(0, 5);
  const avg = customer.orders ? Math.round(customer.spent / customer.orders) : 0;

  return (
    <div className="space-y-5">
      <Link href="/dashboard/customers" className="inline-flex items-center gap-1.5 text-xs font-medium text-muted transition-colors hover:text-fg">
        <ArrowLeft className="h-3.5 w-3.5" /> Back to customers
      </Link>

      <div className="flex flex-col gap-4 rounded-2xl border border-white/[0.08] bg-surface/60 p-5 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-4">
          <Avatar name={customer.name} className="h-14 w-14 text-lg" />
          <div>
            <h1 className="text-xl font-semibold tracking-tight text-fg">{customer.name}</h1>
            <p className="text-sm text-muted">{customer.email}</p>
            <div className="mt-1 flex items-center gap-2">
              <StatusPill status="active" />
              <span className="text-xs text-faint">Customer since 2024</span>
            </div>
          </div>
        </div>
        <div className="flex gap-2">
          <Button variant="secondary" size="sm" onClick={() => toast(`Emailing ${customer.email}`, "info")}>
            <Mail className="h-4 w-4" /> Email
          </Button>
          <Button size="sm" href="/dashboard/discounts">
            <Tag className="h-4 w-4" /> Give discount
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Orders" value={String(customer.orders)} />
        <StatCard label="Total spent" value={ngn(customer.spent)} />
        <StatCard label="Avg. order" value={ngn(avg)} />
        <StatCard label="Last order" value={customer.last} />
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <Panel title="Order history" description={`${history.length} recent orders`}>
            <div className="-mx-5 overflow-x-auto px-5">
              <table className="w-full min-w-[420px] text-sm">
                <thead>
                  <tr className="text-left text-[11px] uppercase tracking-wide text-faint">
                    <th className="pb-3 font-medium">Order</th>
                    <th className="pb-3 font-medium">Date</th>
                    <th className="pb-3 font-medium">Status</th>
                    <th className="pb-3 text-right font-medium">Amount</th>
                  </tr>
                </thead>
                <tbody>
                  {history.map((o) => (
                    <tr key={o.id} className="border-t border-white/[0.06]">
                      <td className="py-3">
                        <Link href={`/dashboard/orders/${encodeURIComponent(o.id)}`} className="font-mono text-xs text-brand-2 hover:underline">
                          {o.id}
                        </Link>
                      </td>
                      <td className="py-3 text-xs text-muted">{o.date}</td>
                      <td className="py-3"><StatusPill status={o.status} /></td>
                      <td className="py-3 text-right font-medium text-fg">{ngn(o.amount)}</td>
                    </tr>
                  ))}
                  {history.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="py-8 text-center text-xs text-faint">No orders recorded yet.</td>
                    </tr>
                  ) : null}
                </tbody>
              </table>
            </div>
          </Panel>
        </div>

        <Panel title="Notes" description="Private to your team">
          <textarea
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Preferences, allergies, follow-ups…"
            className="min-h-[120px] w-full rounded-lg border border-white/[0.08] bg-white/[0.03] px-3 py-2 text-sm text-fg placeholder:text-faint focus:border-white/20 focus:outline-none focus:ring-2 focus:ring-brand/30"
          />
          <Button
            size="sm"
            className="mt-3 w-full"
            onClick={() => {
              toast(note.trim() ? "Note saved" : "Write a note first", note.trim() ? "success" : "error");
            }}
          >
            Save note
          </Button>
        </Panel>
      </div>
    </div>
  );
}
