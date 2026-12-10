"use client";

import { useState } from "react";
import { Bell, CheckCheck } from "lucide-react";
import { Button } from "@/components/ui";
import { PageHeader, Panel, StatCard } from "@/components/dashboard/ui";
import { toast } from "@/components/toast";
import { cn } from "@/lib/utils";

type Notification = {
  id: string;
  title: string;
  body: string;
  time: string;
  type: "order" | "payout" | "stock" | "review" | "system";
  read: boolean;
};

const seed: Notification[] = [
  { id: "n1", title: "New order #ORD-1042", body: "Chiamaka Nwosu placed an order for ₦42,500.", time: "2m ago", type: "order", read: false },
  { id: "n2", title: "Payout sent", body: "₦1.2M was sent to your GTBank account.", time: "26m ago", type: "payout", read: false },
  { id: "n3", title: "Low stock", body: "Cinnamon Roll has only 8 left in stock.", time: "1h ago", type: "stock", read: false },
  { id: "n4", title: "New 5★ review", body: "A customer loved the Maison template.", time: "2h ago", type: "review", read: true },
  { id: "n5", title: "Domain verified", body: "adabakery.com is now live with SSL.", time: "5h ago", type: "system", read: true },
  { id: "n6", title: "Weekly summary ready", body: "Your store made ₦4.82M this month.", time: "1d ago", type: "system", read: true },
];

const tints: Record<Notification["type"], string> = {
  order: "bg-brand-2/15 text-brand-2",
  payout: "bg-lime/15 text-lime",
  stock: "bg-amber/15 text-amber",
  review: "bg-brand-3/15 text-brand-3",
  system: "bg-white/10 text-muted",
};

export default function NotificationsPage() {
  const [list, setList] = useState<Notification[]>(seed);
  const [unreadOnly, setUnreadOnly] = useState(false);

  const unread = list.filter((n) => !n.read).length;
  const filtered = unreadOnly ? list.filter((n) => !n.read) : list;

  function markAll() {
    setList((prev) => prev.map((n) => ({ ...n, read: true })));
    toast("All notifications marked as read", "success");
  }

  function openItem(id: string) {
    setList((prev) => prev.map((n) => (n.id === id ? { ...n, read: true } : n)));
  }

  return (
    <div className="space-y-6">
      <PageHeader title="Notifications" description="Everything happening across your store.">
        <Button variant="secondary" size="sm" onClick={() => setUnreadOnly((v) => !v)}>
          {unreadOnly ? "Show all" : "Unread only"}
        </Button>
        <Button size="sm" onClick={markAll} disabled={unread === 0}>
          <CheckCheck className="h-4 w-4" />
          Mark all read
        </Button>
      </PageHeader>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Unread" value={String(unread)} hint="Needs attention" />
        <StatCard label="Total" value={String(list.length)} />
        <StatCard label="Orders" value={String(list.filter((n) => n.type === "order").length)} />
        <StatCard label="System" value={String(list.filter((n) => n.type === "system").length)} />
      </div>

      <Panel title="Inbox" description={`${filtered.length} shown`}>
        <ul className="divide-y divide-white/[0.06]">
          {filtered.map((n) => (
            <li key={n.id}>
              <button
                onClick={() => openItem(n.id)}
                className="flex w-full items-start gap-3 py-3 text-left"
              >
                <span className={cn("mt-0.5 grid h-9 w-9 shrink-0 place-items-center rounded-lg", tints[n.type])}>
                  <Bell className="h-4 w-4" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-2">
                    <span className={cn("text-sm", n.read ? "text-muted" : "font-semibold text-fg")}>
                      {n.title}
                    </span>
                    {!n.read ? <span className="h-1.5 w-1.5 rounded-full bg-brand" /> : null}
                  </span>
                  <span className="mt-0.5 block text-xs text-muted">{n.body}</span>
                </span>
                <span className="shrink-0 text-[11px] text-faint">{n.time}</span>
              </button>
            </li>
          ))}
          {filtered.length === 0 ? (
            <li className="py-10 text-center text-sm text-faint">You’re all caught up.</li>
          ) : null}
        </ul>
      </Panel>
    </div>
  );
}
