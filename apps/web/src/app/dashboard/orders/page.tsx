"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { Download, Filter, MoreHorizontal, Search } from "lucide-react";
import { Button } from "@/components/ui";
import { Avatar, PageHeader, Panel, StatCard, StatusPill } from "@/components/dashboard/ui";
import { Modal } from "@/components/modal";
import { toast } from "@/components/toast";
import { downloadCSV } from "@/lib/download";
import { ngn, orders as seed, type Order, type OrderStatus } from "@/lib/mock";
import { cn } from "@/lib/utils";

const filters: { key: "all" | OrderStatus; label: string }[] = [
  { key: "all", label: "All" },
  { key: "paid", label: "Paid" },
  { key: "pending", label: "Pending" },
  { key: "refunded", label: "Refunded" },
  { key: "failed", label: "Failed" },
];

export default function OrdersPage() {
  const [list, setList] = useState<Order[]>(seed);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<"all" | OrderStatus>("all");
  const [showFilters, setShowFilters] = useState(true);
  const [selected, setSelected] = useState<Order | null>(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return list.filter((o) => {
      const matchesFilter = filter === "all" || o.status === filter;
      const matchesQuery =
        !q ||
        o.id.toLowerCase().includes(q) ||
        o.customer.toLowerCase().includes(q) ||
        o.email.toLowerCase().includes(q);
      return matchesFilter && matchesQuery;
    });
  }, [list, query, filter]);

  const revenue = list.reduce((sum, o) => sum + (o.status === "paid" ? o.amount : 0), 0);
  const pending = list.filter((o) => o.status === "pending").length;
  const refunded = list.filter((o) => o.status === "refunded").length;

  function exportOrders() {
    if (!filtered.length) {
      toast("Nothing to export", "info");
      return;
    }
    downloadCSV(
      "brandloomia-orders.csv",
      filtered.map((o) => ({
        Order: o.id,
        Customer: o.customer,
        Email: o.email,
        Items: o.items,
        Status: o.status,
        Amount: o.amount,
        Date: o.date,
      })),
    );
    toast(`Exported ${filtered.length} orders`, "success");
  }

  function updateStatus(order: Order, status: OrderStatus) {
    setList((prev) => prev.map((o) => (o.id === order.id ? { ...o, status } : o)));
    setSelected({ ...order, status });
    toast(`${order.id} marked as ${status}`, "success");
  }

  return (
    <div className="space-y-6">
      <PageHeader title="Orders" description="Track and fulfil every order in one place.">
        <Button variant="secondary" size="sm" onClick={() => setShowFilters((v) => !v)}>
          <Filter className="h-3.5 w-3.5" />
          Filter
        </Button>
        <Button variant="secondary" size="sm" onClick={exportOrders}>
          <Download className="h-3.5 w-3.5" />
          Export
        </Button>
      </PageHeader>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Orders" value={String(list.length)} delta="+9.4%" up />
        <StatCard label="Paid revenue" value={ngn(revenue)} delta="+18.2%" up />
        <StatCard label="Pending" value={String(pending)} hint="Awaiting payment" />
        <StatCard label="Refunded" value={String(refunded)} hint="This week" />
      </div>

      <div
        className={cn(
          "flex flex-col gap-3 overflow-hidden transition-all sm:flex-row sm:items-center",
          showFilters ? "max-h-40 opacity-100" : "max-h-0 opacity-0",
        )}
      >
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-faint" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search by order, customer or email…"
            className="h-10 w-full rounded-lg border border-white/[0.08] bg-white/[0.03] pl-9 pr-3 text-sm text-fg placeholder:text-faint focus:border-white/20 focus:outline-none focus:ring-2 focus:ring-brand/30"
          />
        </div>
        <div className="flex gap-2">
          {filters.map((f) => (
            <Button
              key={f.key}
              variant={filter === f.key ? "secondary" : "ghost"}
              size="sm"
              onClick={() => setFilter(f.key)}
            >
              {f.label}
            </Button>
          ))}
        </div>
      </div>

      <Panel
        title="All orders"
        description={`${filtered.length} of ${list.length} orders`}
        action={<span className="text-xs text-faint">Updated just now</span>}
      >
        <div className="-mx-5 overflow-x-auto px-5">
          <table className="w-full min-w-[680px] text-sm">
            <thead>
              <tr className="text-left text-[11px] uppercase tracking-wide text-faint">
                <th className="pb-3 font-medium">Order</th>
                <th className="pb-3 font-medium">Customer</th>
                <th className="pb-3 font-medium">Date</th>
                <th className="pb-3 font-medium">Items</th>
                <th className="pb-3 font-medium">Status</th>
                <th className="pb-3 text-right font-medium">Amount</th>
                <th className="pb-3" />
              </tr>
            </thead>
            <tbody>
              {filtered.map((o) => (
                <tr
                  key={o.id}
                  className="border-t border-white/[0.06] hover:bg-white/[0.02]"
                >
                  <td className="py-3 font-mono text-xs">
                    <Link
                      href={`/dashboard/orders/${encodeURIComponent(o.id)}`}
                      className="text-muted transition-colors hover:text-brand-2"
                    >
                      {o.id}
                    </Link>
                  </td>
                  <td className="py-3">
                    <div className="flex items-center gap-2.5">
                      <Avatar name={o.customer} className="h-7 w-7 text-[10px]" />
                      <div className="min-w-0">
                        <p className="truncate text-[13px] font-medium text-fg">{o.customer}</p>
                        <p className="truncate text-[11px] text-faint">{o.email}</p>
                      </div>
                    </div>
                  </td>
                  <td className="py-3 text-xs text-muted">{o.date}</td>
                  <td className="py-3 text-xs text-muted">{o.items}</td>
                  <td className="py-3">
                    <StatusPill status={o.status} />
                  </td>
                  <td className="py-3 text-right font-medium text-fg">{ngn(o.amount)}</td>
                  <td className="py-3 text-right">
                    <button
                      aria-label="Order actions"
                      onClick={() => setSelected(o)}
                      className="text-faint transition-colors hover:text-fg"
                    >
                      <MoreHorizontal className="h-4 w-4" />
                    </button>
                  </td>
                </tr>
              ))}
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-12 text-center">
                    <p className="text-sm font-medium text-fg">No orders match</p>
                    <p className="mt-1 text-xs text-faint">Try a different search or filter.</p>
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
      </Panel>

      <Modal
        open={selected !== null}
        onClose={() => setSelected(null)}
        title={selected ? `Order ${selected.id}` : "Order"}
        description="Order details and actions"
        footer={
          <>
            <Button variant="secondary" size="sm" onClick={() => setSelected(null)}>
              Close
            </Button>
            {selected && selected.status === "pending" ? (
              <Button size="sm" onClick={() => updateStatus(selected, "paid")}>
                Mark as paid
              </Button>
            ) : null}
            {selected && selected.status === "paid" ? (
              <Button
                size="sm"
                variant="outline"
                className="border-brand/40 text-brand hover:bg-brand/10"
                onClick={() => updateStatus(selected, "refunded")}
              >
                Refund
              </Button>
            ) : null}
          </>
        }
      >
        {selected ? (
          <div className="space-y-3 text-sm">
            <div className="flex items-center justify-between">
              <span className="text-muted">Status</span>
              <StatusPill status={selected.status} />
            </div>
            <div className="flex items-center gap-3 rounded-lg border border-white/[0.06] bg-white/[0.02] p-3">
              <Avatar name={selected.customer} />
              <div className="min-w-0">
                <p className="truncate font-medium text-fg">{selected.customer}</p>
                <p className="truncate text-xs text-faint">{selected.email}</p>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="rounded-lg border border-white/[0.06] bg-white/[0.02] p-3">
                <p className="text-xs text-faint">Items</p>
                <p className="mt-0.5 font-medium text-fg">{selected.items}</p>
              </div>
              <div className="rounded-lg border border-white/[0.06] bg-white/[0.02] p-3">
                <p className="text-xs text-faint">Placed</p>
                <p className="mt-0.5 font-medium text-fg">{selected.date}</p>
              </div>
            </div>
            <div className="flex items-center justify-between rounded-lg border border-white/[0.06] bg-white/[0.02] p-3">
              <span className="text-muted">Total</span>
              <span className="text-base font-semibold text-fg">{ngn(selected.amount)}</span>
            </div>
          </div>
        ) : null}
      </Modal>
    </div>
  );
}
