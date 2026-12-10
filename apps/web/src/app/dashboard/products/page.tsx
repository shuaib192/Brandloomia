"use client";

import { useMemo, useState } from "react";
import { Plus, Search } from "lucide-react";
import { Button } from "@/components/ui";
import { PageHeader, StatCard, StatusPill } from "@/components/dashboard/ui";
import { Modal } from "@/components/modal";
import { toast } from "@/components/toast";
import { ngn, products as seed, type Product } from "@/lib/mock";

const filters = [
  { key: "all", label: "All" },
  { key: "active", label: "Active" },
  { key: "draft", label: "Drafts" },
  { key: "archived", label: "Archived" },
] as const;

const palette = [
  "linear-gradient(135deg,#e9993f,#7c2d12)",
  "linear-gradient(135deg,#d95a30,#7a2e18)",
  "linear-gradient(135deg,#e9b45a,#b45309)",
  "linear-gradient(135deg,#a9c07a,#4d5f3a)",
  "linear-gradient(135deg,#8faa68,#4d5f3a)",
];

const input =
  "h-10 w-full rounded-lg border border-white/[0.08] bg-white/[0.03] px-3 text-sm text-fg placeholder:text-faint focus:border-white/20 focus:outline-none focus:ring-2 focus:ring-brand/30";

type Draft = { name: string; category: string; price: string; stock: string; status: Product["status"] };

const emptyDraft: Draft = { name: "", category: "Bread", price: "", stock: "", status: "active" };

export default function ProductsPage() {
  const [items, setItems] = useState<Product[]>(seed);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<(typeof filters)[number]["key"]>("all");

  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft>(emptyDraft);
  const [saving, setSaving] = useState(false);

  const active = items.filter((p) => p.status === "active").length;
  const low = items.filter((p) => p.stock > 0 && p.stock <= 10).length;
  const out = items.filter((p) => p.stock === 0).length;

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return items.filter((p) => {
      const matchesFilter = filter === "all" || p.status === filter;
      const matchesQuery = !q || p.name.toLowerCase().includes(q) || p.category.toLowerCase().includes(q);
      return matchesFilter && matchesQuery;
    });
  }, [items, query, filter]);

  function openAdd() {
    setEditingId(null);
    setDraft(emptyDraft);
    setModalOpen(true);
  }

  function openEdit(p: Product) {
    setEditingId(p.id);
    setDraft({
      name: p.name,
      category: p.category,
      price: String(p.price),
      stock: String(p.stock),
      status: p.status,
    });
    setModalOpen(true);
  }

  function submit() {
    if (!draft.name.trim()) {
      toast("Give your product a name", "error");
      return;
    }
    const price = Number(draft.price);
    const stock = Number(draft.stock);
    if (!Number.isFinite(price) || price <= 0) {
      toast("Enter a valid price", "error");
      return;
    }
    if (!Number.isFinite(stock) || stock < 0) {
      toast("Enter a valid stock quantity", "error");
      return;
    }

    setSaving(true);
    window.setTimeout(() => {
      if (editingId) {
        setItems((prev) =>
          prev.map((p) =>
            p.id === editingId
              ? { ...p, name: draft.name.trim(), category: draft.category.trim() || "General", price, stock, status: draft.status }
              : p,
          ),
        );
        toast("Product updated", "success");
      } else {
        setItems((prev) => [
          {
            id: `p${Date.now()}`,
            name: draft.name.trim(),
            category: draft.category.trim() || "General",
            price,
            stock,
            sold: 0,
            status: draft.status,
            color: palette[prev.length % palette.length],
          },
          ...prev,
        ]);
        toast("Product added to your store", "success");
      }
      setSaving(false);
      setModalOpen(false);
      setEditingId(null);
    }, 450);
  }

  return (
    <div className="space-y-6">
      <PageHeader title="Products" description="Manage your catalog, stock and pricing.">
        <Button size="sm" onClick={openAdd}>
          <Plus className="h-4 w-4" />
          Add product
        </Button>
      </PageHeader>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Products" value={String(items.length)} />
        <StatCard label="Active" value={String(active)} hint="Visible in your store" />
        <StatCard label="Low stock" value={String(low)} hint="10 or fewer left" />
        <StatCard label="Out of stock" value={String(out)} hint="Needs restocking" />
      </div>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-faint" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search products…"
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

      {filtered.length === 0 ? (
        <div className="grid place-items-center rounded-2xl border border-dashed border-white/10 py-16 text-center">
          <p className="text-sm font-medium text-fg">No products found</p>
          <p className="mt-1 text-xs text-faint">Try a different search or add a new product.</p>
          <Button size="sm" className="mt-4" onClick={openAdd}>
            <Plus className="h-4 w-4" />
            Add product
          </Button>
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {filtered.map((p) => (
            <div
              key={p.id}
              className="overflow-hidden rounded-2xl border border-white/[0.08] bg-surface/60 transition-colors hover:border-white/15"
            >
              <div className="relative h-32" style={{ background: p.color }}>
                <span className="absolute right-3 top-3">
                  <StatusPill status={p.status} />
                </span>
              </div>
              <div className="p-4">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h3 className="truncate text-sm font-semibold text-fg">{p.name}</h3>
                    <p className="text-xs text-faint">{p.category}</p>
                  </div>
                  <p className="shrink-0 text-sm font-semibold text-fg">{ngn(p.price)}</p>
                </div>
                <div className="mt-3 flex items-center justify-between text-xs">
                  <span className="text-faint">{p.sold} sold</span>
                  <span
                    className={
                      p.stock === 0 ? "text-brand" : p.stock <= 10 ? "text-amber" : "text-muted"
                    }
                  >
                    {p.stock === 0 ? "Out of stock" : `${p.stock} in stock`}
                  </span>
                </div>
                <div className="mt-3 flex gap-2">
                  <Button variant="secondary" size="sm" className="flex-1" onClick={() => openEdit(p)}>
                    Edit
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => toast(`Opening preview of ${p.name}…`, "info")}
                  >
                    Preview
                  </Button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editingId ? "Edit product" : "Add product"}
        description={editingId ? "Update the details for this product." : "Add a new item to your catalog."}
        footer={
          <>
            <Button variant="secondary" size="sm" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button size="sm" onClick={submit} disabled={saving}>
              {saving ? "Saving…" : editingId ? "Save changes" : "Add product"}
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <div className="space-y-1.5">
            <label className="text-sm font-medium text-fg/90">Product name</label>
            <input
              className={input}
              placeholder="Sourdough Loaf"
              value={draft.name}
              onChange={(e) => setDraft({ ...draft, name: e.target.value })}
            />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="text-sm font-medium text-fg/90">Category</label>
              <input
                className={input}
                placeholder="Bread"
                value={draft.category}
                onChange={(e) => setDraft({ ...draft, category: e.target.value })}
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-sm font-medium text-fg/90">Status</label>
              <select
                className={input}
                value={draft.status}
                onChange={(e) => setDraft({ ...draft, status: e.target.value as Product["status"] })}
              >
                <option value="active">Active</option>
                <option value="draft">Draft</option>
                <option value="archived">Archived</option>
              </select>
            </div>
            <div className="space-y-1.5">
              <label className="text-sm font-medium text-fg/90">Price (₦)</label>
              <input
                className={input}
                type="number"
                min="0"
                placeholder="2500"
                value={draft.price}
                onChange={(e) => setDraft({ ...draft, price: e.target.value })}
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-sm font-medium text-fg/90">Stock</label>
              <input
                className={input}
                type="number"
                min="0"
                placeholder="42"
                value={draft.stock}
                onChange={(e) => setDraft({ ...draft, stock: e.target.value })}
              />
            </div>
          </div>
        </div>
      </Modal>
    </div>
  );
}
