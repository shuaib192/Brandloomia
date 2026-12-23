"use client";

import { useEffect, useState } from "react";
import { ArrowDown, ArrowUp, Loader2, Plus, Trash2 } from "lucide-react";
import type { Link, MenuKey, MenuResponse, PageSummary } from "@brandloomia/shared";
import { PageHeader, Panel } from "@/components/dashboard/ui";
import { toast } from "@/components/toast";
import { Button } from "@/components/ui";
import { apiFetch, errorMessage } from "@/lib/api";

type Item = { label: string; link: Link; children?: { label: string; link: Link }[] };
type Menus = Record<MenuKey, Item[]>;

const input =
  "h-10 min-w-0 rounded-lg border border-white/[0.08] bg-white/[0.03] px-3 text-sm text-fg placeholder:text-faint focus:border-white/20 focus:outline-none focus:ring-2 focus:ring-brand/30";
const iconButton = "rounded-lg p-2 text-faint hover:bg-white/5 hover:text-fg disabled:pointer-events-none disabled:opacity-30";
const titles: Record<MenuKey, string> = { header: "Top menu", footer: "Footer menu" };

/** Response items carry ids, which the save call doesn't take. */
const strip = (menu: MenuResponse): Item[] =>
  menu.items.map(({ label, link, children }) => ({ label, link, children: children.map((c) => ({ label: c.label, link: c.link })) }));

export default function MenusPage() {
  const [menus, setMenus] = useState<Menus | null>(null);
  const [pages, setPages] = useState<PageSummary[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState<MenuKey | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    void (async () => {
      try {
        const [saved, list] = await Promise.all([
          apiFetch<{ items: MenuResponse[] }>("/menus", { signal }),
          apiFetch<{ items: PageSummary[] }>("/pages?limit=100", { signal }),
        ]);
        if (signal.aborted) return;
        const find = (key: MenuKey) => saved.items.find((menu) => menu.key === key);
        setPages(list.items);
        setMenus({ header: find("header") ? strip(find("header")!) : [], footer: find("footer") ? strip(find("footer")!) : [] });
      } catch (err) {
        if (!signal.aborted) setError(errorMessage(err));
      }
    })();
    return () => controller.abort();
  }, []);

  const set = (key: MenuKey, items: Item[]) => setMenus((prev) => (prev ? { ...prev, [key]: items } : prev));

  async function save(key: MenuKey, items: Item[]) {
    if (items.some((item) => !item.label.trim())) return toast("Every link needs a name", "error");
    setSaving(key);
    try {
      await apiFetch(`/menus/${key}`, { method: "PUT", body: { items } });
      toast("Menu saved. Publish your site to show it.");
    } catch (err) {
      toast(errorMessage(err), "error");
    } finally {
      setSaving(null);
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader title="Menus" description="The links at the top and bottom of your site. An empty menu shows all your pages." />
      {!menus ? (
        <p className="text-sm text-muted">{error ?? "Loading your menus…"}</p>
      ) : (
        (["header", "footer"] as const).map((key) => {
          const items = menus[key];
          const patch = (index: number, change: Partial<Item>) => set(key, items.map((item, i) => (i === index ? { ...item, ...change } : item)));
          const move = (index: number, by: -1 | 1) => {
            const next = [...items];
            const [item] = next.splice(index, 1);
            next.splice(index + by, 0, item);
            set(key, next);
          };
          return (
            <Panel key={key} title={titles[key]}>
              <ul className="space-y-2">
                {items.map((item, index) => (
                  <li key={index} className="flex flex-wrap items-center gap-2">
                    <input aria-label="Link name" className={`${input} flex-1 basis-32`} value={item.label} maxLength={40} onChange={(e) => patch(index, { label: e.target.value })} />
                    <select
                      aria-label="Goes to"
                      className={`${input} flex-1 basis-32`}
                      value={item.link.kind === "page" ? item.link.pageId : item.link.kind}
                      onChange={(e) =>
                        patch(index, {
                          link: e.target.value === "url" ? { kind: "url", url: "https://", newTab: false } : { kind: "page", pageId: e.target.value },
                        })
                      }
                    >
                      {pages.map((page) => (
                        <option key={page.id} value={page.id}>
                          {page.title}
                        </option>
                      ))}
                      <option value="url">Another website, email or phone</option>
                      {item.link.kind === "product" ? <option value="product">A product</option> : null}
                    </select>
                    {item.link.kind === "url" ? (
                      <input
                        aria-label="Web address"
                        className={`${input} flex-1 basis-48`}
                        value={item.link.url}
                        onChange={(e) => patch(index, { link: { kind: "url", url: e.target.value, newTab: false } })}
                      />
                    ) : null}
                    <button type="button" aria-label="Move up" className={iconButton} disabled={index === 0} onClick={() => move(index, -1)}>
                      <ArrowUp className="h-4 w-4" />
                    </button>
                    <button type="button" aria-label="Move down" className={iconButton} disabled={index === items.length - 1} onClick={() => move(index, 1)}>
                      <ArrowDown className="h-4 w-4" />
                    </button>
                    <button type="button" aria-label="Remove link" className={iconButton} onClick={() => set(key, items.filter((_, i) => i !== index))}>
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </li>
                ))}
              </ul>
              {items.length === 0 ? <p className="text-sm text-muted">No links yet, so your site shows all your pages here.</p> : null}
              <div className="mt-4 flex gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  disabled={pages.length === 0 || items.length >= 40}
                  onClick={() => set(key, [...items, { label: pages[0].title.slice(0, 40), link: { kind: "page", pageId: pages[0].id } }])}
                >
                  <Plus className="h-3.5 w-3.5" /> Add link
                </Button>
                <Button type="button" size="sm" disabled={saving !== null} onClick={() => void save(key, items)}>
                  {saving === key ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
                  Save menu
                </Button>
              </div>
            </Panel>
          );
        })
      )}
    </div>
  );
}
