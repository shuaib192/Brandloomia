"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Eye } from "lucide-react";
import { Button } from "@/components/ui";
import { PageHeader, StatusPill } from "@/components/dashboard/ui";
import { toast } from "@/components/toast";

type Template = {
  id: string;
  name: string;
  category: string;
  color: string;
  tag?: "Popular" | "New";
};

const templates: Template[] = [
  { id: "t1", name: "Maison", category: "Store", color: "linear-gradient(135deg,#e9993f,#7c2d12)", tag: "Popular" },
  { id: "t2", name: "Bazaar", category: "Store", color: "linear-gradient(135deg,#d95a30,#7a2e18)" },
  { id: "t3", name: "Studio", category: "Portfolio", color: "linear-gradient(135deg,#2b2b3d,#0a0705)", tag: "New" },
  { id: "t4", name: "Bloom", category: "Booking", color: "linear-gradient(135deg,#8faa68,#4d5f3a)" },
  { id: "t5", name: "Table", category: "Restaurant", color: "linear-gradient(135deg,#e9b45a,#b45309)" },
  { id: "t6", name: "Course", category: "Course", color: "linear-gradient(135deg,#a9c07a,#4d5f3a)", tag: "Popular" },
  { id: "t7", name: "Minimal", category: "Landing", color: "linear-gradient(135deg,#b6472a,#7a2e18)" },
  { id: "t8", name: "Arbor", category: "Portfolio", color: "linear-gradient(135deg,#8faa68,#2f3d24)", tag: "New" },
];

const categories = ["All", "Store", "Portfolio", "Booking", "Restaurant", "Course", "Landing"];

export default function TemplatesPage() {
  const router = useRouter();
  const [category, setCategory] = useState("All");

  const filtered = useMemo(
    () => templates.filter((t) => category === "All" || t.category === category),
    [category],
  );

  return (
    <div className="space-y-6">
      <PageHeader title="Templates" description="Start from a design built to convert." />

      <div className="flex flex-wrap gap-2">
        {categories.map((c) => (
          <Button
            key={c}
            variant={category === c ? "secondary" : "ghost"}
            size="sm"
            onClick={() => setCategory(c)}
          >
            {c}
          </Button>
        ))}
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {filtered.map((t) => (
          <div
            key={t.id}
            className="overflow-hidden rounded-2xl border border-white/[0.08] bg-surface/60 transition-colors hover:border-white/15"
          >
            <div className="relative h-40" style={{ background: t.color }}>
              <div className="absolute inset-0 bg-gradient-to-t from-black/30 to-transparent" />
              {t.tag ? (
                <span className="absolute left-3 top-3 rounded-full bg-black/40 px-2 py-0.5 text-[10px] font-medium text-white backdrop-blur">
                  {t.tag}
                </span>
              ) : null}
              <div className="absolute inset-x-3 bottom-3 space-y-1">
                <span className="block h-1.5 w-2/3 rounded-full bg-white/70" />
                <span className="block h-1.5 w-1/2 rounded-full bg-white/40" />
              </div>
            </div>
            <div className="p-4">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-fg">{t.name}</h3>
                <StatusPill status="active" />
              </div>
              <p className="text-xs text-faint">{t.category}</p>
              <div className="mt-3 flex gap-2">
                <Button
                  variant="secondary"
                  size="sm"
                  className="flex-1"
                  onClick={() => toast(`Opening ${t.name} preview…`, "info")}
                >
                  <Eye className="h-3.5 w-3.5" />
                  Preview
                </Button>
                <Button
                  size="sm"
                  className="flex-1"
                  onClick={() => {
                    toast(`${t.name} applied — customize it now`, "success");
                    router.push("/dashboard/sites");
                  }}
                >
                  Use template
                </Button>
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
