"use client";

import { useMemo, useState } from "react";
import { CalendarPlus, Check, X } from "lucide-react";
import { Button } from "@/components/ui";
import { PageHeader, Panel, StatCard, StatusPill } from "@/components/dashboard/ui";
import { Modal } from "@/components/modal";
import { toast } from "@/components/toast";
import { ngn } from "@/lib/mock";
import { cn } from "@/lib/utils";

type BookingStatus = "confirmed" | "pending" | "cancelled";

type Booking = {
  id: string;
  customer: string;
  service: string;
  date: string;
  time: string;
  amount: number;
  status: BookingStatus;
};

const seed: Booking[] = [
  { id: "b1", customer: "Chiamaka Nwosu", service: "Birthday cake consult", date: "Fri, 11 Dec", time: "10:00", amount: 15000, status: "confirmed" },
  { id: "b2", customer: "Tunde Bello", service: "Pastry class", date: "Fri, 11 Dec", time: "14:30", amount: 25000, status: "pending" },
  { id: "b3", customer: "Grace Adeyemi", service: "Wedding tasting", date: "Sat, 12 Dec", time: "09:00", amount: 40000, status: "confirmed" },
  { id: "b4", customer: "Emeka Obi", service: "Bread subscription setup", date: "Sat, 12 Dec", time: "16:00", amount: 8000, status: "cancelled" },
  { id: "b5", customer: "Fatima Sani", service: "Birthday cake consult", date: "Mon, 14 Dec", time: "11:30", amount: 15000, status: "pending" },
];

const input =
  "h-10 w-full rounded-lg border border-white/[0.08] bg-white/[0.03] px-3 text-sm text-fg placeholder:text-faint focus:border-white/20 focus:outline-none focus:ring-2 focus:ring-brand/30";

export default function BookingsPage() {
  const [list, setList] = useState<Booking[]>(seed);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<"all" | BookingStatus>("all");
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState({ customer: "", service: "Birthday cake consult", date: "", time: "" });

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return list.filter(
      (b) =>
        (filter === "all" || b.status === filter) &&
        (!q || b.customer.toLowerCase().includes(q) || b.service.toLowerCase().includes(q)),
    );
  }, [list, query, filter]);

  const confirmed = list.filter((b) => b.status === "confirmed").length;
  const pending = list.filter((b) => b.status === "pending").length;
  const revenue = list.filter((b) => b.status !== "cancelled").reduce((s, b) => s + b.amount, 0);

  function setStatus(id: string, status: BookingStatus) {
    setList((prev) => prev.map((b) => (b.id === id ? { ...b, status } : b)));
    toast(`Booking ${status}`, "success");
  }

  function create() {
    if (!draft.customer.trim()) {
      toast("Enter the customer's name", "error");
      return;
    }
    setList((prev) => [
      {
        id: `b${Date.now()}`,
        customer: draft.customer.trim(),
        service: draft.service,
        date: draft.date || "TBD",
        time: draft.time || "—",
        amount: 15000,
        status: "pending",
      },
      ...prev,
    ]);
    setDraft({ customer: "", service: "Birthday cake consult", date: "", time: "" });
    setOpen(false);
    toast("Booking created", "success");
  }

  return (
    <div className="space-y-6">
      <PageHeader title="Bookings" description="Appointments, tastings and classes in one calendar.">
        <Button size="sm" onClick={() => setOpen(true)}>
          <CalendarPlus className="h-4 w-4" />
          New booking
        </Button>
      </PageHeader>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Upcoming" value={String(confirmed)} hint="Confirmed" />
        <StatCard label="Pending" value={String(pending)} hint="Awaiting approval" />
        <StatCard label="Booked revenue" value={ngn(revenue)} delta="+9.2%" up />
        <StatCard label="Cancelled" value={String(list.filter((b) => b.status === "cancelled").length)} />
      </div>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search bookings…"
          className="h-10 flex-1 rounded-lg border border-white/[0.08] bg-white/[0.03] px-3 text-sm text-fg placeholder:text-faint focus:border-white/20 focus:outline-none focus:ring-2 focus:ring-brand/30"
        />
        <div className="flex gap-2">
          {(["all", "confirmed", "pending", "cancelled"] as const).map((f) => (
            <Button key={f} variant={filter === f ? "secondary" : "ghost"} size="sm" onClick={() => setFilter(f)}>
              {f === "all" ? "All" : f[0].toUpperCase() + f.slice(1)}
            </Button>
          ))}
        </div>
      </div>

      <Panel title="Schedule" description={`${filtered.length} bookings`}>
        <div className="space-y-2">
          {filtered.map((b) => (
            <div
              key={b.id}
              className="flex flex-col gap-3 rounded-xl border border-white/[0.06] bg-white/[0.02] p-3 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="flex items-center gap-3">
                <div className="w-16 shrink-0 rounded-lg border border-white/[0.08] bg-white/[0.03] px-2 py-1.5 text-center">
                  <p className="text-[10px] uppercase text-faint">{b.date.split(",")[0]}</p>
                  <p className="text-xs font-semibold text-fg">{b.date.split(", ")[1] ?? "—"}</p>
                  <p className="text-[10px] text-faint">{b.time}</p>
                </div>
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-fg">{b.service}</p>
                  <p className="truncate text-xs text-faint">{b.customer}</p>
                </div>
              </div>
              <div className="flex items-center gap-2 sm:shrink-0">
                <span className="mr-1 text-xs font-medium text-fg">{ngn(b.amount)}</span>
                <StatusPill status={b.status} />
                {b.status === "pending" ? (
                  <>
                    <Button size="sm" variant="secondary" onClick={() => setStatus(b.id, "confirmed")}>
                      <Check className="h-3.5 w-3.5" />
                      Accept
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => setStatus(b.id, "cancelled")}>
                      <X className="h-3.5 w-3.5" />
                    </Button>
                  </>
                ) : null}
              </div>
            </div>
          ))}
          {filtered.length === 0 ? (
            <p className="py-10 text-center text-sm text-faint">No bookings match your filters.</p>
          ) : null}
        </div>
      </Panel>

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="New booking"
        description="Add an appointment manually."
        footer={
          <>
            <Button variant="secondary" size="sm" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button size="sm" onClick={create}>
              Create booking
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <div className="space-y-1.5">
            <label className="text-sm font-medium text-fg/90">Customer</label>
            <input
              className={input}
              placeholder="Ada Obi"
              value={draft.customer}
              onChange={(e) => setDraft({ ...draft, customer: e.target.value })}
            />
          </div>
          <div className="space-y-1.5">
            <label className="text-sm font-medium text-fg/90">Service</label>
            <select
              className={input}
              value={draft.service}
              onChange={(e) => setDraft({ ...draft, service: e.target.value })}
            >
              <option>Birthday cake consult</option>
              <option>Pastry class</option>
              <option>Wedding tasting</option>
              <option>Bread subscription setup</option>
            </select>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="text-sm font-medium text-fg/90">Date</label>
              <input
                type="date"
                className={cn(input, "text-fg")}
                value={draft.date}
                onChange={(e) => setDraft({ ...draft, date: e.target.value })}
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-sm font-medium text-fg/90">Time</label>
              <input
                type="time"
                className={cn(input, "text-fg")}
                value={draft.time}
                onChange={(e) => setDraft({ ...draft, time: e.target.value })}
              />
            </div>
          </div>
        </div>
      </Modal>
    </div>
  );
}
