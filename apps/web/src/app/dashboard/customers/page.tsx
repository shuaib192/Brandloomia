"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { Download, Filter, MoreHorizontal, Search, UserPlus } from "lucide-react";
import { Button } from "@/components/ui";
import { Avatar, PageHeader, Panel, StatCard } from "@/components/dashboard/ui";
import { Modal } from "@/components/modal";
import { toast } from "@/components/toast";
import { downloadCSV } from "@/lib/download";
import { customers as seed, ngn, type Customer } from "@/lib/mock";
import { cn } from "@/lib/utils";

const input =
  "h-10 w-full rounded-lg border border-white/[0.08] bg-white/[0.03] px-3 text-sm text-fg placeholder:text-faint focus:border-white/20 focus:outline-none focus:ring-2 focus:ring-brand/30";

export default function CustomersPage() {
  const [list, setList] = useState<Customer[]>(seed);
  const [query, setQuery] = useState("");
  const [addOpen, setAddOpen] = useState(false);
  const [selected, setSelected] = useState<Customer | null>(null);
  const [draft, setDraft] = useState({ name: "", email: "" });
  const [saving, setSaving] = useState(false);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (c) => c.name.toLowerCase().includes(q) || c.email.toLowerCase().includes(q),
    );
  }, [list, query]);

  const totalSpent = list.reduce((sum, c) => sum + c.spent, 0);
  const repeat = list.filter((c) => c.orders > 1).length;

  function exportCustomers() {
    if (!filtered.length) {
      toast("Nothing to export", "info");
      return;
    }
    downloadCSV(
      "brandloomia-customers.csv",
      filtered.map((c) => ({
        Name: c.name,
        Email: c.email,
        Orders: c.orders,
        "Total spent": c.spent,
        "Last order": c.last,
      })),
    );
    toast(`Exported ${filtered.length} customers`, "success");
  }

  function addCustomer() {
    if (!draft.name.trim()) {
      toast("Enter the customer's name", "error");
      return;
    }
    if (!/^\S+@\S+\.\S+$/.test(draft.email)) {
      toast("Enter a valid email address", "error");
      return;
    }
    setSaving(true);
    window.setTimeout(() => {
      setList((prev) => [
        {
          id: `c${Date.now()}`,
          name: draft.name.trim(),
          email: draft.email.trim(),
          orders: 0,
          spent: 0,
          last: "Just now",
        },
        ...prev,
      ]);
      setDraft({ name: "", email: "" });
      setSaving(false);
      setAddOpen(false);
      toast("Customer added", "success");
    }, 450);
  }

  return (
    <div className="space-y-6">
      <PageHeader title="Customers" description="Everyone who has bought from you.">
        <Button variant="secondary" size="sm" onClick={exportCustomers}>
          <Download className="h-3.5 w-3.5" />
          Export
        </Button>
        <Button size="sm" onClick={() => setAddOpen(true)}>
          <UserPlus className="h-4 w-4" />
          Add customer
        </Button>
      </PageHeader>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Customers" value={String(list.length)} delta="+12.1%" up />
        <StatCard label="Lifetime value" value={ngn(Math.round(totalSpent / list.length) || 0)} hint="Average per customer" />
        <StatCard label="Repeat rate" value={`${Math.round((repeat / list.length) * 100)}%`} hint="Bought more than once" />
        <StatCard label="Total spent" value={ngn(totalSpent)} />
      </div>

      <Panel
        title="All customers"
        description={`${filtered.length} of ${list.length} customers`}
        action={
          <div className="relative hidden sm:block">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-faint" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search…"
              className="h-8 w-44 rounded-lg border border-white/[0.08] bg-white/[0.03] pl-8 pr-2 text-xs text-fg placeholder:text-faint focus:border-white/20 focus:outline-none"
            />
          </div>
        }
      >
        <div className="-mx-5 overflow-x-auto px-5">
          <table className="w-full min-w-[620px] text-sm">
            <thead>
              <tr className="text-left text-[11px] uppercase tracking-wide text-faint">
                <th className="pb-3 font-medium">Customer</th>
                <th className="pb-3 font-medium">Orders</th>
                <th className="pb-3 font-medium">Total spent</th>
                <th className="pb-3 font-medium">Last order</th>
                <th className="pb-3" />
              </tr>
            </thead>
            <tbody>
              {filtered.map((c) => (
                <tr key={c.id} className="border-t border-white/[0.06] hover:bg-white/[0.02]">
                  <td className="py-3">
                    <div className="flex items-center gap-2.5">
                      <Avatar name={c.name} className="h-8 w-8 text-[11px]" />
                      <Link href={`/dashboard/customers/${c.id}`} className="min-w-0">
                        <p className="truncate text-[13px] font-medium text-fg">{c.name}</p>
                        <p className="truncate text-[11px] text-faint">{c.email}</p>
                      </Link>
                    </div>
                  </td>
                  <td className="py-3 text-muted">{c.orders}</td>
                  <td className="py-3 font-medium text-fg">{ngn(c.spent)}</td>
                  <td className="py-3 text-xs text-muted">{c.last}</td>
                  <td className="py-3 text-right">
                    <button
                      aria-label="Customer actions"
                      onClick={() => setSelected(c)}
                      className="text-faint transition-colors hover:text-fg"
                    >
                      <MoreHorizontal className="h-4 w-4" />
                    </button>
                  </td>
                </tr>
              ))}
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-12 text-center">
                    <p className="text-sm font-medium text-fg">No customers match</p>
                    <p className="mt-1 text-xs text-faint">Try a different search.</p>
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
      </Panel>

      <div className="flex items-center gap-2 text-xs text-faint">
        <Filter className="h-3.5 w-3.5" />
        Showing {filtered.length} of {list.length} customers
      </div>

      <Modal
        open={addOpen}
        onClose={() => setAddOpen(false)}
        title="Add customer"
        description="Manually add someone to your customer list."
        footer={
          <>
            <Button variant="secondary" size="sm" onClick={() => setAddOpen(false)}>
              Cancel
            </Button>
            <Button size="sm" onClick={addCustomer} disabled={saving}>
              {saving ? "Adding…" : "Add customer"}
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <div className="space-y-1.5">
            <label className="text-sm font-medium text-fg/90">Full name</label>
            <input
              className={input}
              placeholder="Ada Obi"
              value={draft.name}
              onChange={(e) => setDraft({ ...draft, name: e.target.value })}
            />
          </div>
          <div className="space-y-1.5">
            <label className="text-sm font-medium text-fg/90">Email</label>
            <input
              type="email"
              className={input}
              placeholder="ada@mail.com"
              value={draft.email}
              onChange={(e) => setDraft({ ...draft, email: e.target.value })}
            />
          </div>
        </div>
      </Modal>

      <Modal
        open={selected !== null}
        onClose={() => setSelected(null)}
        title={selected?.name ?? "Customer"}
        description={selected?.email}
        footer={
          <>
            <Button variant="secondary" size="sm" onClick={() => setSelected(null)}>
              Close
            </Button>
            <Button size="sm" onClick={() => {
              toast(`Opening email to ${selected?.email}`, "info");
              setSelected(null);
            }}>
              Email customer
            </Button>
          </>
        }
      >
        {selected ? (
          <div className="space-y-3 text-sm">
            <div className="flex items-center gap-3 rounded-lg border border-white/[0.06] bg-white/[0.02] p-3">
              <Avatar name={selected.name} />
              <div className="min-w-0">
                <p className="truncate font-medium text-fg">{selected.name}</p>
                <p className="truncate text-xs text-faint">{selected.email}</p>
              </div>
            </div>
            <div className={cn("grid grid-cols-2 gap-3")}>
              <div className="rounded-lg border border-white/[0.06] bg-white/[0.02] p-3">
                <p className="text-xs text-faint">Orders</p>
                <p className="mt-0.5 font-medium text-fg">{selected.orders}</p>
              </div>
              <div className="rounded-lg border border-white/[0.06] bg-white/[0.02] p-3">
                <p className="text-xs text-faint">Total spent</p>
                <p className="mt-0.5 font-medium text-fg">{ngn(selected.spent)}</p>
              </div>
            </div>
            <div className="flex items-center justify-between rounded-lg border border-white/[0.06] bg-white/[0.02] p-3">
              <span className="text-muted">Last order</span>
              <span className="text-fg">{selected.last}</span>
            </div>
          </div>
        ) : null}
      </Modal>
    </div>
  );
}
