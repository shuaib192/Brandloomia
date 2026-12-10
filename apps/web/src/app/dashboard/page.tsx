import Link from "next/link";
import { ArrowUpRight, Plus } from "lucide-react";
import { Button } from "@/components/ui";
import { ExportButton } from "@/components/dashboard/export-button";
import {
  AreaChart,
  Avatar,
  PageHeader,
  Panel,
  Progress,
  StatCard,
  StatusPill,
} from "@/components/dashboard/ui";
import {
  activity,
  dashboardStats,
  ngn,
  recentOrders,
  revenueLabels,
  revenueSeries,
  topProducts,
  traffic,
} from "@/lib/mock";

export default function DashboardPage() {
  return (
    <div className="space-y-6">
      <PageHeader
        title="Overview"
        description="Here's how Ada's Bakery is performing this month."
      >
        <ExportButton
          filename="brandloomia-revenue.csv"
          rows={revenueSeries.map((value, i) => ({
            Month: revenueLabels[i],
            "Revenue (₦k)": value,
          }))}
        />
        <Button size="sm" href="/dashboard/products">
          <Plus className="h-4 w-4" />
          New product
        </Button>
      </PageHeader>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {dashboardStats.map((s) => (
          <StatCard key={s.label} {...s} />
        ))}
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Panel
          className="lg:col-span-2"
          title="Revenue"
          description="Last 12 months"
          action={<span className="text-xs text-faint">NGN</span>}
        >
          <AreaChart data={revenueSeries} labels={revenueLabels} id="revenue" />
          <div className="mt-4 grid grid-cols-3 gap-3 border-t border-white/[0.06] pt-4">
            <div>
              <p className="text-xs text-faint">Total</p>
              <p className="mt-1 text-sm font-semibold text-fg">₦4.82M</p>
            </div>
            <div>
              <p className="text-xs text-faint">Avg. order</p>
              <p className="mt-1 text-sm font-semibold text-fg">₦3,755</p>
            </div>
            <div>
              <p className="text-xs text-faint">Refunds</p>
              <p className="mt-1 text-sm font-semibold text-fg">0.8%</p>
            </div>
          </div>
        </Panel>

        <Panel title="Traffic sources" description="Where visitors come from">
          <div className="space-y-4">
            {traffic.map((t) => (
              <div key={t.label}>
                <div className="mb-1.5 flex items-center justify-between text-sm">
                  <span className="text-muted">{t.label}</span>
                  <span className="font-medium text-fg">{t.value}%</span>
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/[0.06]">
                  <div
                    className="h-full rounded-full"
                    style={{ width: `${t.value}%`, background: t.color }}
                  />
                </div>
              </div>
            ))}
          </div>
          <div className="mt-5 rounded-xl border border-white/[0.06] bg-white/[0.02] p-3">
            <p className="text-xs text-faint">Total visits this month</p>
            <p className="mt-1 text-lg font-semibold text-fg">19,050</p>
            <p className="mt-0.5 text-[11px] text-lime">+14.6% vs last month</p>
          </div>
        </Panel>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Panel
          className="lg:col-span-2"
          title="Recent orders"
          action={
            <Link
              href="/dashboard/orders"
              className="inline-flex items-center gap-1 text-xs font-medium text-muted transition-colors hover:text-fg"
            >
              View all <ArrowUpRight className="h-3 w-3" />
            </Link>
          }
        >
          <div className="-mx-5 overflow-x-auto px-5">
            <table className="w-full min-w-[520px] text-sm">
              <thead>
                <tr className="text-left text-[11px] uppercase tracking-wide text-faint">
                  <th className="pb-3 font-medium">Order</th>
                  <th className="pb-3 font-medium">Customer</th>
                  <th className="pb-3 font-medium">Status</th>
                  <th className="pb-3 text-right font-medium">Amount</th>
                </tr>
              </thead>
              <tbody>
                {recentOrders.slice(0, 6).map((o) => (
                  <tr key={o.id} className="border-t border-white/[0.06]">
                    <td className="py-3 font-mono text-xs text-muted">{o.id}</td>
                    <td className="py-3">
                      <div className="flex items-center gap-2.5">
                        <Avatar name={o.customer} className="h-7 w-7 text-[10px]" />
                        <div className="min-w-0">
                          <p className="truncate text-[13px] font-medium text-fg">{o.customer}</p>
                          <p className="truncate text-[11px] text-faint">{o.email}</p>
                        </div>
                      </div>
                    </td>
                    <td className="py-3">
                      <StatusPill status={o.status} />
                    </td>
                    <td className="py-3 text-right font-medium text-fg">{ngn(o.amount)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>

        <Panel title="Top products" description="Best sellers this month">
          <ul className="space-y-4">
            {topProducts.map((p, i) => (
              <li key={p.name} className="flex items-center gap-3">
                <span
                  className="grid h-9 w-9 shrink-0 place-items-center rounded-lg text-[10px] font-bold text-white/90"
                  style={{ background: p.color }}
                >
                  {i + 1}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[13px] font-medium text-fg">{p.name}</p>
                  <p className="text-[11px] text-faint">{p.units} sold</p>
                  <Progress value={(p.units / 214) * 100} className="mt-1.5" />
                </div>
                <span className="text-xs font-medium text-fg">{ngn(p.revenue)}</span>
              </li>
            ))}
          </ul>
        </Panel>
      </div>

      <Panel title="Activity" description="Latest across your store">
        <ul className="space-y-3">
          {activity.map((a) => (
            <li key={a.text} className="flex items-center gap-3">
              <span className={`grid h-2 w-2 place-items-center rounded-full ${a.tint}`} />
              <span className="flex-1 text-sm text-muted">{a.text}</span>
              <span className="text-[11px] text-faint">{a.time} ago</span>
            </li>
          ))}
        </ul>
      </Panel>
    </div>
  );
}
