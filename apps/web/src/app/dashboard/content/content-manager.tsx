"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { ArrowDown, ArrowUp, Loader2, Pencil, Plus, RefreshCw, Trash2 } from "lucide-react";
import { Button } from "@/components/ui";
import { StatusPill } from "@/components/dashboard/ui";
import { Modal } from "@/components/modal";
import { toast } from "@/components/toast";
import { apiFetch, errorMessage, isUnauthenticated } from "@/lib/api";
import { IMAGE_ACCEPT, uploadImage } from "@/lib/upload";
import type { Collection, Field } from "./collections";
import { toBody, toValues, validate, type Item, type Values } from "./form-values";

const inputClass =
  "w-full rounded-lg border border-white/[0.08] bg-white/[0.03] px-3 text-sm text-fg placeholder:text-faint focus:border-white/20 focus:outline-none focus:ring-2 focus:ring-brand/30";
const iconButton =
  "rounded-lg p-2 text-faint transition-colors hover:bg-white/5 hover:text-fg disabled:pointer-events-none disabled:opacity-30";

interface Category {
  id: string;
  name: string;
}

/** Reordering needs every id, so read all pages. */
async function fetchAll(path: string, signal: AbortSignal): Promise<Item[]> {
  const items: Item[] = [];
  let cursor: string | null = null;
  do {
    const page: { items: Item[]; nextCursor: string | null } = await apiFetch(
      `${path}?limit=100${cursor ? `&cursor=${cursor}` : ""}`,
      { signal },
    );
    items.push(...page.items);
    cursor = page.nextCursor;
  } while (cursor);
  return items;
}

export function ContentManager({ collection }: { collection: Collection }) {
  const router = useRouter();
  const [items, setItems] = useState<Item[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [editing, setEditing] = useState<Item | "new" | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const reload = () => setAttempt((n) => n + 1);

  useEffect(() => {
    const controller = new AbortController();
    void (async () => {
      try {
        const [list, cats] = await Promise.all([
          fetchAll(collection.path, controller.signal),
          collection.categoryPath
            ? apiFetch<{ items: Category[] }>(collection.categoryPath, { signal: controller.signal })
            : Promise.resolve({ items: [] }),
        ]);
        if (controller.signal.aborted) return;
        setItems(list);
        setCategories(cats.items);
        setError(null);
      } catch (err) {
        if (controller.signal.aborted) return;
        if (isUnauthenticated(err)) router.replace("/login");
        else setError(errorMessage(err));
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    })();
    return () => controller.abort();
  }, [attempt, collection, router]);

  async function act(id: string, run: () => Promise<unknown>, done: string) {
    setBusy(id);
    try {
      await run();
      toast(done);
      reload();
    } catch (err) {
      toast(errorMessage(err), "error");
    } finally {
      setBusy(null);
    }
  }

  function move(index: number, by: -1 | 1) {
    const next = [...items];
    const [item] = next.splice(index, 1);
    next.splice(index + by, 0, item);
    void act(item.id, () => apiFetch(`${collection.path}/order`, { method: "PUT", body: { ids: next.map((i) => i.id) } }), "Order saved");
  }

  function remove(item: Item) {
    if (!window.confirm(`Delete "${String(item[collection.titleField])}"? This can't be undone.`)) return;
    void act(item.id, () => apiFetch(`${collection.path}/${item.id}`, { method: "DELETE" }), "Deleted");
  }

  if (loading) {
    return (
      <div className="flex items-center gap-2 rounded-2xl border border-white/[0.08] bg-surface/60 p-6 text-sm text-muted">
        <Loader2 className="h-4 w-4 animate-spin" /> Loading…
      </div>
    );
  }

  if (error) {
    return (
      <div className="rounded-2xl border border-white/[0.08] bg-surface/60 p-6 text-sm text-muted">
        <p>{error}</p>
        <Button type="button" variant="secondary" size="sm" className="mt-3" onClick={reload}>
          <RefreshCw className="h-3.5 w-3.5" /> Try again
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex justify-end">
        <Button type="button" size="sm" onClick={() => setEditing("new")}>
          <Plus className="h-3.5 w-3.5" /> Add {collection.singular}
        </Button>
      </div>

      {items.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-white/15 p-10 text-center text-sm text-muted">{collection.empty}</div>
      ) : (
        <ul className="divide-y divide-white/[0.06] rounded-2xl border border-white/[0.08] bg-surface/60">
          {items.map((item, index) => {
            const title = String(item[collection.titleField]);
            const subtitle = collection.subtitleField ? item[collection.subtitleField] : null;
            const status = collection.isBlog ? String(item.status) : item.isPublished ? "published" : "hidden";
            return (
              <li key={item.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                <div className="min-w-0 flex-1 basis-48">
                  <p className="truncate text-sm font-medium text-fg">{title}</p>
                  {typeof subtitle === "string" && subtitle ? <p className="truncate text-xs text-faint">{subtitle}</p> : null}
                </div>
                <StatusPill status={status} />
                {collection.isBlog ? (
                  <>
                    {item.status !== "published" || item.hasUnpublishedChanges ? (
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        disabled={busy !== null}
                        onClick={() => void act(item.id, () => apiFetch(`/posts/${item.id}/publish`, { method: "POST" }), "Post is live")}
                      >
                        {item.status === "published" ? "Publish changes" : "Publish"}
                      </Button>
                    ) : null}
                    {item.status === "published" ? (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        disabled={busy !== null}
                        onClick={() => void act(item.id, () => apiFetch(`/posts/${item.id}/unpublish`, { method: "POST" }), "Post taken down")}
                      >
                        Unpublish
                      </Button>
                    ) : null}
                  </>
                ) : (
                  <>
                    <button type="button" aria-label={`Move ${title} up`} className={iconButton} disabled={index === 0 || busy !== null} onClick={() => move(index, -1)}>
                      <ArrowUp className="h-4 w-4" />
                    </button>
                    <button type="button" aria-label={`Move ${title} down`} className={iconButton} disabled={index === items.length - 1 || busy !== null} onClick={() => move(index, 1)}>
                      <ArrowDown className="h-4 w-4" />
                    </button>
                  </>
                )}
                <button type="button" aria-label={`Edit ${title}`} className={iconButton} onClick={() => setEditing(item)}>
                  <Pencil className="h-4 w-4" />
                </button>
                <button type="button" aria-label={`Delete ${title}`} className={iconButton} disabled={busy !== null} onClick={() => remove(item)}>
                  <Trash2 className="h-4 w-4" />
                </button>
              </li>
            );
          })}
        </ul>
      )}

      {editing ? (
        <ItemForm
          collection={collection}
          item={editing === "new" ? null : editing}
          categories={categories}
          onCategory={(category) => setCategories((prev) => [...prev, category])}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            reload();
          }}
        />
      ) : null}
    </div>
  );
}

function ItemForm({
  collection,
  item,
  categories,
  onCategory,
  onClose,
  onSaved,
}: {
  collection: Collection;
  item: Item | null;
  categories: Category[];
  onCategory: (category: Category) => void;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [values, setValues] = useState<Values>(() => toValues(collection.fields, item));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = (name: string, value: string | boolean) => setValues((prev) => ({ ...prev, [name]: value }));

  async function save(event: FormEvent) {
    event.preventDefault();
    const problem = validate(collection.fields, values);
    if (problem) return setError(problem);
    setSaving(true);
    setError(null);
    try {
      await apiFetch(item ? `${collection.path}/${item.id}` : collection.path, {
        method: item ? "PATCH" : "POST",
        body: toBody(collection.fields, values, item),
      });
      toast("Saved");
      onSaved();
    } catch (err) {
      setError(errorMessage(err));
      setSaving(false);
    }
  }

  async function addCategory() {
    const name = window.prompt("New category name")?.trim();
    if (!name || !collection.categoryPath) return;
    try {
      const created = await apiFetch<Category>(collection.categoryPath, { method: "POST", body: { name } });
      onCategory(created);
      set("categoryId", created.id);
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  async function pick(name: string, file: File | undefined) {
    if (!file) return;
    setSaving(true);
    setError(null);
    try {
      set(name, (await uploadImage(file)).id);
    } catch (err) {
      setError(err instanceof Error ? err.message : errorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  function control(field: Field) {
    const value = String(values[field.name] ?? "");
    if (field.kind === "image") {
      return (
        <div className="flex items-center gap-3">
          <input
            id={field.name}
            type="file"
            accept={IMAGE_ACCEPT}
            className="min-w-0 flex-1 text-xs text-muted file:mr-3 file:rounded-full file:border-0 file:bg-white/10 file:px-3 file:py-1.5 file:text-fg"
            onChange={(e) => void pick(field.name, e.target.files?.[0])}
          />
          {value ? (
            <button type="button" className="text-xs text-faint hover:text-brand" onClick={() => set(field.name, "")}>
              Remove picture
            </button>
          ) : null}
        </div>
      );
    }
    const common = { id: field.name, value, required: field.required, maxLength: field.max };
    if (field.kind === "textarea" || field.kind === "rich") {
      return (
        <textarea
          {...common}
          className={`${inputClass} py-2 ${field.kind === "rich" ? "min-h-40" : "min-h-20"}`}
          onChange={(e) => set(field.name, e.target.value)}
        />
      );
    }
    if (field.kind === "category" || field.kind === "rating") {
      const options =
        field.kind === "rating"
          ? [5, 4, 3, 2, 1].map((n) => ({ id: String(n), name: `${n} star${n > 1 ? "s" : ""}` }))
          : categories;
      return (
        <div className="flex gap-2">
          <select id={field.name} value={value} className={`${inputClass} h-10`} onChange={(e) => set(field.name, e.target.value)}>
            <option value="">None</option>
            {options.map((option) => (
              <option key={option.id} value={option.id}>
                {option.name}
              </option>
            ))}
          </select>
          {field.kind === "category" ? (
            <Button type="button" variant="secondary" size="sm" className="h-10" onClick={() => void addCategory()}>
              New
            </Button>
          ) : null}
        </div>
      );
    }
    return (
      <input
        {...common}
        type={field.kind === "price" ? "text" : field.kind}
        inputMode={field.kind === "price" ? "decimal" : undefined}
        className={`${inputClass} h-10`}
        onChange={(e) => set(field.name, e.target.value)}
      />
    );
  }

  return (
    <Modal open onClose={onClose} title={`${item ? "Edit" : "Add"} ${collection.singular}`}>
      <form onSubmit={(e) => void save(e)} className="space-y-3">
        {collection.fields.map((field) =>
          field.kind === "toggle" ? (
            <label key={field.name} className="flex items-center gap-2 text-sm text-fg">
              <input type="checkbox" checked={values[field.name] === true} onChange={(e) => set(field.name, e.target.checked)} className="h-4 w-4 accent-brand" />
              {field.label}
            </label>
          ) : (
            <div key={field.name} className="space-y-1.5">
              <label htmlFor={field.name} className="block text-xs font-medium text-fg/90">
                {field.label}
              </label>
              {control(field)}
              {field.hint ? <p className="text-[11px] text-faint">{field.hint}</p> : null}
            </div>
          ),
        )}
        {error ? (
          <p role="alert" className="text-sm text-red-300">
            {error}
          </p>
        ) : null}
        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="ghost" size="sm" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" size="sm" disabled={saving}>
            {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
            Save
          </Button>
        </div>
      </form>
    </Modal>
  );
}
