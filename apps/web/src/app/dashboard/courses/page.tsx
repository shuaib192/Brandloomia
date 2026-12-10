"use client";

import { useState } from "react";
import { BookOpen, Plus, Users } from "lucide-react";
import { Button } from "@/components/ui";
import { PageHeader, StatCard, StatusPill } from "@/components/dashboard/ui";
import { Modal } from "@/components/modal";
import { toast } from "@/components/toast";
import { ngn } from "@/lib/mock";

type Course = {
  id: string;
  title: string;
  lessons: number;
  students: number;
  price: number;
  status: "published" | "draft";
  color: string;
};

const seed: Course[] = [
  { id: "co1", title: "Sourdough From Scratch", lessons: 12, students: 184, price: 15000, status: "published", color: "linear-gradient(135deg,#e9993f,#7c2d12)" },
  { id: "co2", title: "Perfect Pastries at Home", lessons: 9, students: 96, price: 12000, status: "published", color: "linear-gradient(135deg,#d95a30,#7a2e18)" },
  { id: "co3", title: "Cake Decorating Basics", lessons: 15, students: 0, price: 20000, status: "draft", color: "linear-gradient(135deg,#a9c07a,#4d5f3a)" },
];

const input =
  "h-10 w-full rounded-lg border border-white/[0.08] bg-white/[0.03] px-3 text-sm text-fg placeholder:text-faint focus:border-white/20 focus:outline-none focus:ring-2 focus:ring-brand/30";

export default function CoursesPage() {
  const [list, setList] = useState<Course[]>(seed);
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState({ title: "", lessons: "", price: "" });

  const students = list.reduce((s, c) => s + c.students, 0);
  const revenue = list.reduce((s, c) => s + c.students * c.price, 0);

  function toggle(id: string) {
    setList((prev) =>
      prev.map((c) =>
        c.id === id ? { ...c, status: c.status === "published" ? "draft" : "published" } : c,
      ),
    );
    toast("Course updated", "success");
  }

  function create() {
    if (!draft.title.trim()) {
      toast("Give your course a title", "error");
      return;
    }
    setList((prev) => [
      {
        id: `co${Date.now()}`,
        title: draft.title.trim(),
        lessons: Number(draft.lessons) || 0,
        students: 0,
        price: Number(draft.price) || 0,
        status: "draft",
        color: "linear-gradient(135deg,#e9b45a,#b45309)",
      },
      ...prev,
    ]);
    setDraft({ title: "", lessons: "", price: "" });
    setOpen(false);
    toast("Course created — add your lessons next", "success");
  }

  return (
    <div className="space-y-6">
      <PageHeader title="Courses" description="Teach what you know and sell it on autopilot.">
        <Button size="sm" onClick={() => setOpen(true)}>
          <Plus className="h-4 w-4" />
          New course
        </Button>
      </PageHeader>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Courses" value={String(list.length)} />
        <StatCard label="Students" value={String(students)} delta="+16.2%" up />
        <StatCard label="Course revenue" value={ngn(revenue)} delta="+24.1%" up />
        <StatCard
          label="Published"
          value={String(list.filter((c) => c.status === "published").length)}
          hint="Live in your store"
        />
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {list.map((c) => (
          <div
            key={c.id}
            className="overflow-hidden rounded-2xl border border-white/[0.08] bg-surface/60 transition-colors hover:border-white/15"
          >
            <div className="relative h-28" style={{ background: c.color }}>
              <span className="absolute right-3 top-3">
                <StatusPill status={c.status} />
              </span>
            </div>
            <div className="p-4">
              <h3 className="truncate text-sm font-semibold text-fg">{c.title}</h3>
              <div className="mt-2 flex items-center gap-4 text-xs text-faint">
                <span className="flex items-center gap-1">
                  <BookOpen className="h-3.5 w-3.5" /> {c.lessons} lessons
                </span>
                <span className="flex items-center gap-1">
                  <Users className="h-3.5 w-3.5" /> {c.students}
                </span>
              </div>
              <div className="mt-3 flex items-center justify-between">
                <span className="text-sm font-semibold text-fg">{ngn(c.price)}</span>
                <div className="flex gap-2">
                  <Button variant="ghost" size="sm" onClick={() => toast(`Previewing ${c.title}…`, "info")}>
                    Preview
                  </Button>
                  <Button variant="secondary" size="sm" onClick={() => toggle(c.id)}>
                    {c.status === "published" ? "Unpublish" : "Publish"}
                  </Button>
                </div>
              </div>
            </div>
          </div>
        ))}
      </div>

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="New course"
        description="Set up the basics now; add lessons after."
        footer={
          <>
            <Button variant="secondary" size="sm" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button size="sm" onClick={create}>
              Create course
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <div className="space-y-1.5">
            <label className="text-sm font-medium text-fg/90">Course title</label>
            <input
              className={input}
              placeholder="Sourdough From Scratch"
              value={draft.title}
              onChange={(e) => setDraft({ ...draft, title: e.target.value })}
            />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="text-sm font-medium text-fg/90">Lessons</label>
              <input
                type="number"
                className={input}
                placeholder="12"
                value={draft.lessons}
                onChange={(e) => setDraft({ ...draft, lessons: e.target.value })}
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-sm font-medium text-fg/90">Price (₦)</label>
              <input
                type="number"
                className={input}
                placeholder="15000"
                value={draft.price}
                onChange={(e) => setDraft({ ...draft, price: e.target.value })}
              />
            </div>
          </div>
        </div>
      </Modal>
    </div>
  );
}
