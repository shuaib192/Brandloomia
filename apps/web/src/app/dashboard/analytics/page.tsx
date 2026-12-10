import { AreaChart, Bars, PageHeader, Panel, StatCard } from "@/components/dashboard/ui";
import { ExportButton } from "@/components/dashboard/export-button";
import { revenueLabels, revenueSeries, traffic } from "@/lib/mock";

const weekly = [42, 55, 48, 61, 74, 68, 82, 91];
const weekLabels = ["W1", "W2", "W3", "W4", "W5", "W6", "W7", "W8"];

export default function AnalyticsPage() {
  return (
    <div className="space-y-6">
      <PageHeader title="Analytics" description="Understand your traffic, sales and customers.">
        <ExportButton
          filename="brandloomia-analytics.csv"
          label="Export report"
          rows={revenueSeries.map((value, i) => ({
            Month: revenueLabels[i],
            "Revenue (₦k)": value,
          }))}
        />
      </PageHeader>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Visitors" value="19,050" delta="+14.6%" up />
        <StatCard label="Page views" value="61,204" delta="+11.2%" up />
        <StatCard label="Conversion" value="3.8%" delta="-0.4%" />
        <StatCard label="Avg. session" value="3m 12s" delta="+8.0%" up />
      </div>

      <Panel title="Revenue over time" description="Last 12 months">
        <AreaChart data={revenueSeries} labels={revenueLabels} id="analytics" />
      </Panel>

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Orders per week" description="Last 8 weeks">
          <Bars data={weekly} labels={weekLabels} />
        </Panel>

        <Panel title="Traffic breakdown" description="Sessions by source">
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
          <div className="mt-5 grid grid-cols-2 gap-2">
            <div className="rounded-lg border border-white/[0.06] bg-white/[0.02] p-3">
              <p className="text-[10px] text-faint">New visitors</p>
              <p className="mt-0.5 text-sm font-semibold text-fg">13,840</p>
            </div>
            <div className="rounded-lg border border-white/[0.06] bg-white/[0.02] p-3">
              <p className="text-[10px] text-faint">Returning</p>
              <p className="mt-0.5 text-sm font-semibold text-fg">5,210</p>
            </div>
          </div>
        </Panel>
      </div>
    </div>
  );
}
