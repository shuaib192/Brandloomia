"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  ChevronDown,
  ChevronUp,
  Eye,
  EyeOff,
  Loader2,
  Plus,
  RefreshCw,
  Rocket,
  Save,
  Trash2,
} from "lucide-react";
import type {
  PageDetail as ApiPageDetail,
  PageSummary,
  PublishResponse,
  SectionType,
  SiteResponse,
  SiteSettings,
  SiteTheme,
  TemplateKey,
  UpdatePageInput,
  UpdateSiteInput,
} from "@brandloomia/shared";
import { useAuth } from "@/components/auth-provider";
import { siteAddress } from "@/lib/config";
import { Button } from "@/components/ui";
import { PageHeader, StatusPill } from "@/components/dashboard/ui";
import { toast } from "@/components/toast";
import { ApiError, apiFetch, errorMessage, isUnauthenticated } from "@/lib/api";
import { cn } from "@/lib/utils";
import { SectionEditor } from "./section-editor";
import { SitePreview } from "./site-preview";
import type { EditorSection } from "./types";

type PageDetail = Omit<ApiPageDetail, "sections"> & { sections: EditorSection[] };
type PageList = { items: PageSummary[] };

const inputClass =
  "h-10 w-full rounded-lg border border-white/[0.08] bg-white/[0.03] px-3 text-sm text-fg placeholder:text-faint focus:border-white/20 focus:outline-none focus:ring-2 focus:ring-brand/30";
const areaClass =
  "min-h-[76px] w-full rounded-lg border border-white/[0.08] bg-white/[0.03] px-3 py-2 text-sm text-fg placeholder:text-faint focus:border-white/20 focus:outline-none focus:ring-2 focus:ring-brand/30";

const templates: { key: TemplateKey; name: string; description: string; color: string }[] = [
  { key: "classic", name: "Classic", description: "Timeless local-business layout", color: "linear-gradient(135deg,#e9993f,#7c2d12)" },
  { key: "storefront", name: "Storefront", description: "Product-first online shop", color: "linear-gradient(135deg,#d95a30,#7a2e18)" },
  { key: "creative", name: "Creative", description: "Editorial portfolio layout", color: "linear-gradient(135deg,#8faa68,#4d5f3a)" },
];

const sectionTypes: { key: SectionType; label: string }[] = [
  { key: "hero", label: "Hero" },
  { key: "about", label: "About" },
  { key: "services", label: "Services" },
  { key: "portfolio", label: "Portfolio" },
  { key: "team", label: "Team" },
  { key: "testimonials", label: "Testimonials" },
  { key: "faq", label: "FAQ" },
  { key: "contact", label: "Contact" },
  { key: "cta", label: "Call to action" },
  { key: "blog-list", label: "Blog list" },
  { key: "product-grid", label: "Product grid" },
];

const sectionLabel = (type: SectionType) => sectionTypes.find((item) => item.key === type)?.label ?? type;

// Kept in step with the API by the type: the web app imports only types from @brandloomia/shared,
// whose source can't be loaded by the dev server.
const THEME_FONTS: SiteTheme["headingFont"][] = ["Inter", "DM Sans", "Poppins", "Montserrat", "Open Sans", "Lato", "Playfair Display", "Lora", "Merriweather"];

type Tab = "site" | "pages" | "sections";
const tabs: { key: Tab; label: string }[] = [
  { key: "site", label: "Site" },
  { key: "pages", label: "Pages" },
  { key: "sections", label: "Sections" },
];

interface SiteDraft {
  templateKey: TemplateKey;
  theme: SiteTheme;
  settings: SiteSettings;
}

function draftOf(site: SiteResponse): SiteDraft {
  return { templateKey: site.templateKey, theme: site.theme, settings: site.settings };
}

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <label className="block space-y-1.5">
      <span className="block text-xs font-medium text-fg/90">{label}</span>
      {children}
      {hint ? <span className="block text-[11px] text-faint">{hint}</span> : null}
    </label>
  );
}

function ToggleRow({
  title,
  description,
  checked,
  onChange,
}: {
  title: string;
  description?: string;
  checked: boolean;
  onChange: (value: boolean) => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className="flex w-full items-center justify-between gap-3 rounded-lg border border-white/[0.06] bg-white/[0.02] px-3 py-2.5 text-left transition-colors hover:border-white/15"
    >
      <span className="min-w-0">
        <span className="block text-sm text-fg">{title}</span>
        {description ? <span className="block text-[11px] text-faint">{description}</span> : null}
      </span>
      <span
        className={cn(
          "relative h-5 w-9 shrink-0 rounded-full transition-colors",
          checked ? "bg-brand" : "bg-white/10",
        )}
      >
        <span
          className={cn(
            "absolute top-0.5 h-4 w-4 rounded-full bg-white transition-transform",
            checked ? "translate-x-4" : "translate-x-0.5",
          )}
        />
      </span>
    </button>
  );
}

export function SiteEditor() {
  const router = useRouter();
  const { me, refresh } = useAuth();
  const tenant = me.tenants.find((item) => item.id === me.activeTenantId) ?? me.tenants[0];
  const brandName = tenant?.name ?? "";
  const [site, setSite] = useState<SiteResponse | null>(null);
  const [draft, setDraft] = useState<SiteDraft | null>(null);
  const [dirty, setDirty] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [tab, setTab] = useState<Tab>("site");
  const [savingSite, setSavingSite] = useState(false);
  const [publishing, setPublishing] = useState(false);

  const [pages, setPages] = useState<PageSummary[]>([]);
  const [selectedPageId, setSelectedPageId] = useState<string | null>(null);
  const [pageDetail, setPageDetail] = useState<PageDetail | null>(null);
  const [pageLoading, setPageLoading] = useState(false);
  const [pageRefresh, setPageRefresh] = useState(0);

  const [pageTitle, setPageTitle] = useState("");
  const [pageSlug, setPageSlug] = useState("");
  const [pagePublished, setPagePublished] = useState(true);
  const [seoTitle, setSeoTitle] = useState("");
  const [seoDescription, setSeoDescription] = useState("");
  const [seoCanonical, setSeoCanonical] = useState("");
  const [savingPage, setSavingPage] = useState(false);
  const [newTitle, setNewTitle] = useState("Home");
  const [newSlug, setNewSlug] = useState("");
  const [addingPage, setAddingPage] = useState(false);
  const [pageBusy, setPageBusy] = useState(false);

  const [newSectionType, setNewSectionType] = useState<SectionType>("hero");
  const [addingSection, setAddingSection] = useState(false);
  const [openSectionId, setOpenSectionId] = useState<string | null>(null);
  const [savingSectionId, setSavingSectionId] = useState<string | null>(null);
  const [sectionBusyId, setSectionBusyId] = useState<string | null>(null);

  const handleError = useCallback((error: unknown) => {
    if (isUnauthenticated(error)) {
      router.replace("/login");
      return;
    }
    toast(errorMessage(error), "error");
  }, [router]);

  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    void (async () => {
      try {
        const [detail, list] = await Promise.all([
          apiFetch<SiteResponse>("/site", { signal: controller.signal }),
          apiFetch<PageList>("/pages?limit=100", { signal: controller.signal }),
        ]);
        if (!active) return;
        setSite(detail);
        setDraft(draftOf(detail));
        setDirty(false);
        setPages(list.items);
        setSelectedPageId((prev) => {
          if (prev && list.items.some((page) => page.id === prev)) return prev;
          return list.items[0]?.id ?? null;
        });
        setLoadError(null);
      } catch (error) {
        if (!active || controller.signal.aborted) return;
        if (isUnauthenticated(error)) {
          router.replace("/login");
          return;
        }
        setLoadError(errorMessage(error));
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
      controller.abort();
    };
  }, [attempt, router]);

  useEffect(() => {
    if (!selectedPageId) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setPageDetail(null);
      return;
    }
    const controller = new AbortController();
    let active = true;
    setPageLoading(true);
    void (async () => {
      try {
        const detail = await apiFetch<PageDetail>(`/pages/${selectedPageId}`, {
          signal: controller.signal,
        });
        if (!active) return;
        setPageDetail(detail);
      } catch (error) {
        if (!active || controller.signal.aborted) return;
        if (isUnauthenticated(error)) {
          router.replace("/login");
          return;
        }
        toast(errorMessage(error), "error");
      } finally {
        if (active) setPageLoading(false);
      }
    })();
    return () => {
      active = false;
      controller.abort();
    };
  }, [pageRefresh, router, selectedPageId]);

  useEffect(() => {
    if (!pageDetail) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setPageTitle(pageDetail.title);
    setPageSlug(pageDetail.slug);
    setPagePublished(pageDetail.isPublished);
    setSeoTitle(pageDetail.seo.title ?? "");
    setSeoDescription(pageDetail.seo.description ?? "");
    setSeoCanonical(pageDetail.seo.canonical ?? "");
  }, [pageDetail]);

  function touchDraft(updater: (current: SiteDraft) => SiteDraft) {
    setDraft((current) => (current ? updater(current) : current));
    setDirty(true);
  }

  function patchContact(key: keyof SiteSettings["contact"], value: string) {
    touchDraft((current) => ({
      ...current,
      settings: { ...current.settings, contact: { ...current.settings.contact, [key]: value || undefined } },
    }));
  }

  function patchName(value: string) {
    touchDraft((current) => ({ ...current, settings: { ...current.settings, name: value || undefined } }));
  }

  function patchSocial(key: keyof SiteSettings["socials"], value: string) {
    touchDraft((current) => ({
      ...current,
      settings: { ...current.settings, socials: { ...current.settings.socials, [key]: value.trim() || undefined } },
    }));
  }

  function patchTheme(patch: Partial<SiteTheme>) {
    touchDraft((current) => ({ ...current, theme: { ...current.theme, ...patch } }));
  }

  async function saveSite() {
    if (!site || !draft || savingSite) return;
    setSavingSite(true);
    const body: UpdateSiteInput = {
      templateKey: draft.templateKey,
      theme: draft.theme,
      settings: draft.settings,
    };
    try {
      const updated = await apiFetch<SiteResponse>("/site", { method: "PATCH", body });
      setSite(updated);
      setDraft(draftOf(updated));
      setDirty(false);
      toast("Site settings saved", "success");
      // The workspace label shows the website name.
      refresh().catch(() => {});
    } catch (error) {
      handleError(error);
    } finally {
      setSavingSite(false);
    }
  }

  async function changePublished(publish: boolean) {
    if (!site || publishing) return;
    if (publish && dirty) {
      toast("Save your site changes before publishing", "info");
      return;
    }
    setPublishing(true);
    try {
      const result = await apiFetch<PublishResponse>(
        `/site/${publish ? "publish" : "unpublish"}`,
        publish ? { method: "POST", body: { note: null } } : { method: "POST" },
      );
      setSite((prev) => (prev ? { ...prev, status: result.status, publishedAt: result.publishedAt } : prev));
      toast(
        publish
          ? "Site published — the latest visible pages are now live"
          : "Site unpublished — visitors will see a coming-soon page",
        "success",
      );
    } catch (error) {
      const problems = error instanceof ApiError ? error.details?.problems : undefined;
      if (Array.isArray(problems) && problems.length > 0) {
        toast((problems as { message: string }[]).map((item) => item.message).join(" · "), "error");
      } else {
        handleError(error);
      }
    } finally {
      setPublishing(false);
    }
  }

  function updatePageListFromDetail(detail: PageDetail) {
    const { sections: _sections, ...summary } = detail;
    void _sections;
    setPages((prev) =>
      prev.map((item) =>
        item.id === summary.id
          ? summary
          : item,
      ),
    );
  }

  async function savePage() {
    if (!site || !pageDetail || savingPage) return;
    if (!pageTitle.trim()) {
      toast("Give the page a title", "error");
      return;
    }
    setSavingPage(true);
    const body: UpdatePageInput = {
      title: pageTitle.trim(),
      ...(pageDetail.isHome ? {} : { slug: pageSlug.trim().toLowerCase() }),
      isPublished: pagePublished,
      seo: {
        ...pageDetail.seo,
        title: seoTitle.trim() || undefined,
        description: seoDescription.trim() || undefined,
        canonical: seoCanonical.trim() || undefined,
      },
    };
    try {
      const updated = await apiFetch<PageSummary>(`/pages/${pageDetail.id}`, {
        method: "PATCH",
        body,
      });
      setPageDetail((prev) => (prev ? { ...prev, ...updated } : prev));
      updatePageListFromDetail({ ...pageDetail, ...updated });
      toast("Page saved", "success");
    } catch (error) {
      handleError(error);
    } finally {
      setSavingPage(false);
    }
  }

  async function togglePagePublished(page: PageSummary) {
    if (!site || pageBusy) return;
    setPageBusy(true);
    try {
      const updated = await apiFetch<PageSummary>(`/pages/${page.id}`, {
        method: "PATCH",
        body: { isPublished: !page.isPublished },
      });
      setPages((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
      setPageDetail((prev) => (prev && prev.id === updated.id ? { ...prev, ...updated } : prev));
      toast(updated.isPublished ? "Page included when published" : "Page hidden from publish", "success");
    } catch (error) {
      handleError(error);
    } finally {
      setPageBusy(false);
    }
  }

  async function addPage() {
    if (!site || addingPage) return;
    const noPages = pages.length === 0;
    const title = newTitle.trim();
    const slug = noPages ? "" : newSlug.trim().toLowerCase();
    if (!title) {
      toast("Give the page a title", "error");
      return;
    }
    if (!noPages && !slug) {
      toast("Enter a page address, like about or contact", "error");
      return;
    }
    setAddingPage(true);
    try {
      const created = await apiFetch<PageSummary>("/pages", {
        method: "POST",
        body: noPages ? { title, isHome: true } : { slug, title },
      });
      setPages((prev) => [...prev, created]);
      setSelectedPageId(created.id);
      setNewTitle(noPages ? "About" : "");
      setNewSlug("");
      setTab("sections");
      toast(noPages ? "Home page created — add sections to it" : "Page added", "success");
    } catch (error) {
      handleError(error);
    } finally {
      setAddingPage(false);
    }
  }

  async function togglePageInList(page: PageSummary) {
    await togglePagePublished(page);
  }

  async function movePage(index: number, direction: -1 | 1) {
    if (!site || pageBusy) return;
    const target = index + direction;
    if (target < 0 || target >= pages.length) return;
    const reordered = [...pages];
    const [moved] = reordered.splice(index, 1);
    if (!moved) return;
    reordered.splice(target, 0, moved);
    setPageBusy(true);
    try {
      const result = await apiFetch<PageList>("/pages/order", {
        method: "PUT",
        body: { ids: reordered.map((page) => page.id) },
      });
      setPages(result.items);
    } catch (error) {
      handleError(error);
    } finally {
      setPageBusy(false);
    }
  }

  async function deletePage(page: PageSummary) {
    if (!site || pageBusy) return;
    if (page.isHome) {
      toast("The home page can't be deleted", "info");
      return;
    }
    if (!window.confirm(`Delete “${page.title}” and all its sections? This can't be undone.`)) return;
    setPageBusy(true);
    try {
      await apiFetch<void>(`/pages/${page.id}`, { method: "DELETE" });
      const result = await apiFetch<PageList>("/pages?limit=100");
      setPages(result.items);
      if (selectedPageId === page.id) {
        setSelectedPageId(result.items[0]?.id ?? null);
      }
      toast("Page deleted", "success");
    } catch (error) {
      handleError(error);
    } finally {
      setPageBusy(false);
    }
  }

  async function addSection() {
    if (!site || !pageDetail || addingSection) return;
    setAddingSection(true);
    try {
      const created = await apiFetch<EditorSection>(
        `/pages/${pageDetail.id}/sections`,
        { method: "POST", body: { type: newSectionType } },
      );
      setPageDetail((prev) => (prev ? { ...prev, sections: [...prev.sections, created] } : prev));
      setOpenSectionId(created.id);
      toast(`${sectionLabel(created.type)} section added`, "success");
    } catch (error) {
      handleError(error);
    } finally {
      setAddingSection(false);
    }
  }

  async function saveSection(sectionId: string, data: unknown) {
    if (!site || !pageDetail) return;
    setSavingSectionId(sectionId);
    try {
      const updated = await apiFetch<EditorSection>(
        `/sections/${sectionId}`,
        { method: "PATCH", body: { data } },
      );
      setPageDetail((prev) =>
        prev ? { ...prev, sections: prev.sections.map((item) => (item.id === updated.id ? updated : item)) } : prev,
      );
      toast("Section saved", "success");
    } catch (error) {
      handleError(error);
    } finally {
      setSavingSectionId(null);
    }
  }

  async function toggleSectionVisible(section: EditorSection) {
    if (!site || !pageDetail || sectionBusyId) return;
    setSectionBusyId(section.id);
    try {
      const updated = await apiFetch<EditorSection>(
        `/sections/${section.id}`,
        { method: "PATCH", body: { visible: !section.visible } },
      );
      setPageDetail((prev) =>
        prev ? { ...prev, sections: prev.sections.map((item) => (item.id === updated.id ? updated : item)) } : prev,
      );
    } catch (error) {
      handleError(error);
    } finally {
      setSectionBusyId(null);
    }
  }

  async function moveSection(index: number, direction: -1 | 1) {
    if (!site || !pageDetail || sectionBusyId) return;
    const target = index + direction;
    if (target < 0 || target >= pageDetail.sections.length) return;
    const reordered = [...pageDetail.sections];
    const [moved] = reordered.splice(index, 1);
    if (!moved) return;
    reordered.splice(target, 0, moved);
    setSectionBusyId(moved.id);
    try {
      const result = await apiFetch<{ items: EditorSection[] }>(
        `/pages/${pageDetail.id}/sections/order`,
        { method: "PUT", body: { ids: reordered.map((section) => section.id) } },
      );
      setPageDetail((prev) => (prev ? { ...prev, sections: result.items } : prev));
    } catch (error) {
      handleError(error);
    } finally {
      setSectionBusyId(null);
    }
  }

  async function deleteSection(section: EditorSection) {
    if (!site || !pageDetail || sectionBusyId) return;
    if (!window.confirm(`Remove the ${sectionLabel(section.type)} section?`)) return;
    setSectionBusyId(section.id);
    try {
      await apiFetch<void>(
        `/sections/${section.id}`,
        { method: "DELETE" },
      );
      setPageDetail((prev) =>
        prev ? { ...prev, sections: prev.sections.filter((item) => item.id !== section.id) } : prev,
      );
      if (openSectionId === section.id) setOpenSectionId(null);
      setPageRefresh((n) => n + 1);
      toast("Section removed", "success");
    } catch (error) {
      handleError(error);
    } finally {
      setSectionBusyId(null);
    }
  }

  if (loading) {
    return (
      <div className="flex items-center gap-2 rounded-2xl border border-white/[0.08] bg-surface/60 p-6 text-sm text-muted">
        <Loader2 className="h-4 w-4 animate-spin" /> Loading your site…
      </div>
    );
  }

  if (loadError || !site || !draft) {
    return (
      <div className="space-y-5">
        <Link href="/dashboard/sites" className="inline-flex items-center gap-1.5 text-xs font-medium text-muted hover:text-fg">
          <ArrowLeft className="h-3.5 w-3.5" /> Back to sites
        </Link>
        <div className="rounded-2xl border border-brand/25 bg-brand/10 p-6">
          <p className="text-sm font-medium">We couldn&apos;t open this site</p>
          <p className="mt-1 text-sm text-muted">{loadError ?? "Site not found"}</p>
          <Button
            variant="secondary"
            size="sm"
            className="mt-4"
            onClick={() => {
              setLoading(true);
              setAttempt((n) => n + 1);
            }}
          >
            <RefreshCw className="h-3.5 w-3.5" /> Try again
          </Button>
        </div>
      </div>
    );
  }

  const statusText = site.status === "published" ? "published" : site.status;
  const previewPage = pageDetail && pageDetail.id === selectedPageId ? pageDetail : null;

  return (
    <div className="space-y-5">
      <Link
        href="/dashboard/sites"
        className="inline-flex items-center gap-1.5 text-xs font-medium text-muted transition-colors hover:text-fg"
      >
        <ArrowLeft className="h-3.5 w-3.5" /> Back to sites
      </Link>

      <PageHeader
        title={brandName || "Untitled site"}
        description={`${templates.find((item) => item.key === site.templateKey)?.name ?? site.templateKey} template${tenant ? ` · ${siteAddress(tenant.slug)}` : ""}`}
      >
        {site.status === "published" ? (
          <Button variant="secondary" size="sm" disabled={publishing} onClick={() => void changePublished(false)}>
            Unpublish
          </Button>
        ) : null}
        <Button
          size="sm"
          disabled={publishing || (dirty && site.status !== "published")}
          title={dirty ? "Save your site changes before publishing" : undefined}
          onClick={() => void changePublished(true)}
        >
          {publishing ? <Loader2 className="h-4 w-4 animate-spin" /> : <Rocket className="h-4 w-4" />}
          {publishing ? "Publishing…" : site.status === "published" ? "Republish" : "Publish"}
        </Button>
      </PageHeader>

      {dirty ? (
        <div className="flex flex-col gap-3 rounded-xl border border-amber/25 bg-amber/10 px-4 py-3 text-sm sm:flex-row sm:items-center sm:justify-between">
          <p className="text-fg">You have unsaved site changes.</p>
          <Button size="sm" onClick={() => void saveSite()} disabled={savingSite}>
            {savingSite ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
            Save changes
          </Button>
        </div>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-[420px_1fr]">
        <div className="rounded-2xl border border-white/[0.08] bg-surface/60">
          <div className="flex border-b border-white/[0.06] p-2">
            {tabs.map((item) => (
              <button
                key={item.key}
                type="button"
                onClick={() => setTab(item.key)}
                className={cn(
                  "flex-1 rounded-lg px-2.5 py-1.5 text-[12px] font-medium transition-colors",
                  tab === item.key ? "bg-white/[0.07] text-fg" : "text-muted hover:text-fg",
                )}
              >
                {item.label}
              </button>
            ))}
          </div>

          <div className="p-4">
            {tab === "site" ? (
              <div className="space-y-4">
                <div>
                  <p className="mb-2 text-xs font-medium text-fg/90">Template</p>
                  <div className="grid grid-cols-3 gap-2">
                    {templates.map((item) => (
                      <button
                        key={item.key}
                        type="button"
                        aria-pressed={draft.templateKey === item.key}
                        onClick={() => touchDraft((current) => ({ ...current, templateKey: item.key }))}
                        className={cn(
                          "overflow-hidden rounded-lg border text-left transition-colors",
                          draft.templateKey === item.key ? "border-brand" : "border-white/10 hover:border-white/25",
                        )}
                      >
                        <span className="block h-12" style={{ background: item.color }} />
                        <span className="block px-2 py-1.5 text-[11px] font-medium text-fg">{item.name}</span>
                      </button>
                    ))}
                  </div>
                  <p className="mt-1.5 text-[11px] text-faint">
                    Switching templates keeps your pages and section content.
                  </p>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <Field label="Primary colour">
                    <ColorInput value={draft.theme.primaryColor} onChange={(value) => patchTheme({ primaryColor: value })} />
                  </Field>
                  <Field label="Secondary colour">
                    <ColorInput value={draft.theme.secondaryColor} onChange={(value) => patchTheme({ secondaryColor: value })} />
                  </Field>
                  <Field label="Heading font">
                    <select className={inputClass} value={draft.theme.headingFont} onChange={(e) => patchTheme({ headingFont: e.target.value as SiteTheme["headingFont"] })}>
                      {THEME_FONTS.map((font) => <option key={font} value={font}>{font}</option>)}
                    </select>
                  </Field>
                  <Field label="Body font">
                    <select className={inputClass} value={draft.theme.bodyFont} onChange={(e) => patchTheme({ bodyFont: e.target.value as SiteTheme["bodyFont"] })}>
                      {THEME_FONTS.map((font) => <option key={font} value={font}>{font}</option>)}
                    </select>
                  </Field>
                </div>

                <div className="border-t border-white/[0.06] pt-4">
                  <Field label="Website name" hint="Also used in emails and your dashboard. Change your web address in Settings.">
                    <input
                      className={inputClass}
                      value={draft.settings.name ?? ""}
                      maxLength={80}
                      onChange={(e) => patchName(e.target.value)}
                      placeholder="Shown at the top and bottom of your site"
                    />
                  </Field>
                </div>
                <div className="space-y-3 border-t border-white/[0.06] pt-4">
                  <p className="text-xs font-semibold uppercase tracking-[0.14em] text-faint">Contact details</p>
                  <div className="grid grid-cols-2 gap-3">
                    <Field label="Email">
                      <input
                        className={inputClass}
                        type="email"
                        value={draft.settings.contact.email ?? ""}
                        onChange={(e) => patchContact("email", e.target.value)}
                        placeholder="hello@business.com"
                      />
                    </Field>
                    <Field label="Phone">
                      <input
                        className={inputClass}
                        value={draft.settings.contact.phone ?? ""}
                        onChange={(e) => patchContact("phone", e.target.value)}
                        placeholder="+234…"
                      />
                    </Field>
                    <Field label="WhatsApp">
                      <input
                        className={inputClass}
                        value={draft.settings.contact.whatsapp ?? ""}
                        onChange={(e) => patchContact("whatsapp", e.target.value)}
                        placeholder="+234…"
                      />
                    </Field>
                    <Field label="Address">
                      <input
                        className={inputClass}
                        value={draft.settings.contact.address ?? ""}
                        onChange={(e) => patchContact("address", e.target.value)}
                        placeholder="Lagos, Nigeria"
                      />
                    </Field>
                  </div>
                </div>

                <div className="space-y-3 border-t border-white/[0.06] pt-4">
                  <p className="text-xs font-semibold uppercase tracking-[0.14em] text-faint">Social links</p>
                  <div className="grid grid-cols-2 gap-3">
                    <Field label="Instagram">
                      <input className={inputClass} placeholder="https://instagram.com/…" value={draft.settings.socials.instagram ?? ""} onChange={(e) => patchSocial("instagram", e.target.value)} />
                    </Field>
                    <Field label="Facebook">
                      <input className={inputClass} placeholder="https://facebook.com/…" value={draft.settings.socials.facebook ?? ""} onChange={(e) => patchSocial("facebook", e.target.value)} />
                    </Field>
                    <Field label="X">
                      <input className={inputClass} placeholder="https://x.com/…" value={draft.settings.socials.x ?? ""} onChange={(e) => patchSocial("x", e.target.value)} />
                    </Field>
                    <Field label="TikTok">
                      <input className={inputClass} placeholder="https://tiktok.com/@…" value={draft.settings.socials.tiktok ?? ""} onChange={(e) => patchSocial("tiktok", e.target.value)} />
                    </Field>
                    <Field label="YouTube">
                      <input className={inputClass} placeholder="https://youtube.com/@…" value={draft.settings.socials.youtube ?? ""} onChange={(e) => patchSocial("youtube", e.target.value)} />
                    </Field>
                    <Field label="LinkedIn">
                      <input className={inputClass} placeholder="https://linkedin.com/…" value={draft.settings.socials.linkedin ?? ""} onChange={(e) => patchSocial("linkedin", e.target.value)} />
                    </Field>
                  </div>
                </div>

                <Button size="sm" className="w-full" onClick={() => void saveSite()} disabled={savingSite || !dirty}>
                  {savingSite ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
                  Save site settings
                </Button>
              </div>
            ) : null}

            {tab === "pages" ? (
              <div className="space-y-4">
                {pages.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-white/15 p-4 text-center">
                    <p className="text-sm font-medium text-fg">Create your home page</p>
                    <p className="mt-1 text-xs text-muted">
                      Your home page is the first thing visitors see and can&apos;t be deleted.
                    </p>
                  </div>
                ) : null}

                {pages.length > 0 ? (
                  <>
                    <div className="space-y-1.5">
                      {pages.map((page, index) => (
                        <div
                          key={page.id}
                          className={cn(
                            "flex items-center gap-1.5 rounded-lg border px-2.5 py-2 transition-colors",
                            page.id === selectedPageId ? "border-brand/50 bg-brand/10" : "border-white/[0.06] bg-white/[0.02]",
                          )}
                        >
                          <button
                            type="button"
                            onClick={() => setSelectedPageId(page.id)}
                            className="min-w-0 flex-1 text-left"
                          >
                            <span className="block truncate text-sm text-fg">{page.title}</span>
                            <span className="block truncate text-[11px] text-faint">/{page.slug}</span>
                          </button>
                          <button
                            type="button"
                            title={page.isPublished ? "Included when published" : "Hidden from publish"}
                            aria-label={page.isPublished ? `Hide ${page.title} from publish` : `Include ${page.title} in publish`}
                            onClick={() => void togglePageInList(page)}
                            className={cn("grid h-7 w-7 place-items-center rounded-md hover:bg-white/5", page.isPublished ? "text-lime" : "text-faint")}
                          >
                            {page.isPublished ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
                          </button>
                          <button
                            type="button"
                            aria-label={`Move ${page.title} up`}
                            disabled={index === 0 || pageBusy}
                            onClick={() => void movePage(index, -1)}
                            className="grid h-7 w-7 place-items-center rounded-md text-faint hover:bg-white/5 hover:text-fg disabled:opacity-30"
                          >
                            <ArrowUp className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            aria-label={`Move ${page.title} down`}
                            disabled={index === pages.length - 1 || pageBusy}
                            onClick={() => void movePage(index, 1)}
                            className="grid h-7 w-7 place-items-center rounded-md text-faint hover:bg-white/5 hover:text-fg disabled:opacity-30"
                          >
                            <ArrowDown className="h-3.5 w-3.5" />
                          </button>
                          {!page.isHome ? (
                            <button
                              type="button"
                              aria-label={`Delete ${page.title}`}
                              disabled={pageBusy}
                              onClick={() => void deletePage(page)}
                              className="grid h-7 w-7 place-items-center rounded-md text-faint hover:bg-white/5 hover:text-brand disabled:opacity-30"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          ) : null}
                        </div>
                      ))}
                    </div>

                    <div className="flex gap-2 border-t border-white/[0.06] pt-4">
                      <input
                        className={inputClass}
                        placeholder="New page title"
                        value={newTitle}
                        maxLength={100}
                        onChange={(e) => setNewTitle(e.target.value)}
                      />
                      <input
                        className={cn(inputClass, "w-36")}
                        placeholder="about"
                        value={newSlug}
                        onChange={(e) => setNewSlug(e.target.value.toLowerCase().replace(/[^a-z0-9/-]/g, "-"))}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") void addPage();
                        }}
                      />
                      <Button type="button" size="sm" onClick={() => void addPage()} disabled={addingPage} aria-label="Add page">
                        {addingPage ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />}
                      </Button>
                    </div>
                  </>
                ) : (
                  <div className="flex gap-2">
                    <input
                      className={inputClass}
                      placeholder="Home"
                      value={newTitle}
                      maxLength={100}
                      onChange={(e) => setNewTitle(e.target.value)}
                    />
                    <Button type="button" size="sm" onClick={() => void addPage()} disabled={addingPage}>
                      {addingPage ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />}
                      Create home page
                    </Button>
                  </div>
                )}

                {selectedPageId && pageDetail ? (
                  <div className="space-y-3 border-t border-white/[0.06] pt-4">
                    <div className="flex items-center justify-between">
                      <p className="text-xs font-semibold uppercase tracking-[0.14em] text-faint">Page settings</p>
                      <StatusPill status={pageDetail.isPublished ? "published" : "draft"} />
                    </div>
                    {pageLoading ? (
                      <div className="flex items-center gap-2 text-xs text-muted"><Loader2 className="h-3.5 w-3.5 animate-spin" /> Loading page…</div>
                    ) : (
                      <>
                        <Field label="Title">
                          <input className={inputClass} value={pageTitle} maxLength={100} onChange={(e) => setPageTitle(e.target.value)} />
                        </Field>
                        <Field
                          label="Address"
                          hint={pageDetail.isHome ? "The home page address is fixed." : "Lowercase words separated by hyphens."}
                        >
                          <div className="flex items-center rounded-lg border border-white/[0.08] bg-white/[0.03] pl-3 focus-within:border-white/20 focus-within:ring-2 focus-within:ring-brand/30">
                            <span className="shrink-0 text-xs text-faint">/</span>
                            <input
                              className="h-10 min-w-0 flex-1 bg-transparent px-1.5 text-sm text-fg placeholder:text-faint focus:outline-none disabled:text-faint"
                              value={pageSlug}
                              disabled={pageDetail.isHome}
                              placeholder="about"
                              onChange={(e) => setPageSlug(e.target.value.toLowerCase().replace(/[^a-z0-9/-]/g, "-"))}
                            />
                          </div>
                        </Field>
                        <Field label="SEO title">
                          <input className={inputClass} value={seoTitle} maxLength={70} placeholder="Defaults to the page title" onChange={(e) => setSeoTitle(e.target.value)} />
                        </Field>
                        <Field label="SEO description">
                          <textarea className={areaClass} value={seoDescription} maxLength={160} placeholder="Up to 160 characters" onChange={(e) => setSeoDescription(e.target.value)} />
                        </Field>
                        <Field label="Canonical URL" hint="Optional https:// address.">
                          <input className={inputClass} value={seoCanonical} placeholder="https://…" onChange={(e) => setSeoCanonical(e.target.value)} />
                        </Field>
                        <ToggleRow
                          title="Include this page when publishing"
                          checked={pagePublished}
                          onChange={setPagePublished}
                        />
                        <Button size="sm" className="w-full" onClick={() => void savePage()} disabled={savingPage}>
                          {savingPage ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
                          Save page
                        </Button>
                      </>
                    )}
                  </div>
                ) : null}
              </div>
            ) : null}

            {tab === "sections" ? (
              <div className="space-y-4">
                {pages.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-white/15 p-5 text-center">
                    <p className="text-sm font-medium text-fg">Add a page first</p>
                    <p className="mt-1 text-xs text-muted">Sections live inside pages. Create your home page to start building.</p>
                    <Button size="sm" className="mt-3" onClick={() => setTab("pages")}>
                      Go to pages
                    </Button>
                  </div>
                ) : (
                  <>
                    <Field label="Page">
                      <select
                        className={inputClass}
                        value={selectedPageId ?? ""}
                        onChange={(e) => {
                          setSelectedPageId(e.target.value || null);
                          setOpenSectionId(null);
                        }}
                      >
                        {pages.map((page) => (
                          <option key={page.id} value={page.id}>{page.title} (/{page.slug})</option>
                        ))}
                      </select>
                    </Field>

                    {pageLoading && !pageDetail ? (
                      <div className="flex items-center gap-2 text-xs text-muted"><Loader2 className="h-3.5 w-3.5 animate-spin" /> Loading page…</div>
                    ) : null}

                    {pageDetail ? (
                      <>
                        <div className="flex gap-2 rounded-xl border border-white/[0.06] bg-white/[0.02] p-2">
                          <select
                            className={inputClass}
                            value={newSectionType}
                            onChange={(e) => setNewSectionType(e.target.value as SectionType)}
                            aria-label="Section type"
                          >
                            {sectionTypes.map((type) => (
                              <option key={type.key} value={type.key}>{type.label}</option>
                            ))}
                          </select>
                          <Button type="button" size="sm" onClick={() => void addSection()} disabled={addingSection}>
                            {addingSection ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />}
                            Add
                          </Button>
                        </div>

                        {pageDetail.sections.length === 0 ? (
                          <div className="rounded-xl border border-dashed border-white/15 p-5 text-center text-xs text-muted">
                            This page has no sections yet. Add one above — the preview updates as soon as you save it.
                          </div>
                        ) : (
                          <div className="space-y-2">
                            {pageDetail.sections.map((section, index) => {
                              const open = openSectionId === section.id;
                              return (
                                <div key={section.id} className="overflow-hidden rounded-xl border border-white/[0.08] bg-white/[0.02]">
                                  <div className="flex items-center gap-1 px-2 py-2">
                                    <button
                                      type="button"
                                      onClick={() => setOpenSectionId(open ? null : section.id)}
                                      aria-expanded={open}
                                      className="flex min-w-0 flex-1 items-center gap-2 rounded-md px-1 py-1 text-left hover:bg-white/5"
                                    >
                                      {open ? <ChevronUp className="h-3.5 w-3.5 text-faint" /> : <ChevronDown className="h-3.5 w-3.5 text-faint" />}
                                      <span className="truncate text-sm font-medium text-fg">{sectionLabel(section.type)}</span>
                                      {!section.visible ? <span className="rounded-full bg-white/10 px-1.5 py-0.5 text-[10px] text-faint">hidden</span> : null}
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => void toggleSectionVisible(section)}
                                      disabled={sectionBusyId === section.id}
                                      aria-label={section.visible ? `Hide ${sectionLabel(section.type)}` : `Show ${sectionLabel(section.type)}`}
                                      title={section.visible ? "Visible in preview and publish" : "Hidden"}
                                      className={cn("grid h-7 w-7 place-items-center rounded-md hover:bg-white/5 disabled:opacity-40", section.visible ? "text-lime" : "text-faint")}
                                    >
                                      {section.visible ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
                                    </button>
                                    <button
                                      type="button"
                                      aria-label={`Move ${sectionLabel(section.type)} up`}
                                      disabled={index === 0 || sectionBusyId !== null}
                                      onClick={() => void moveSection(index, -1)}
                                      className="grid h-7 w-7 place-items-center rounded-md text-faint hover:bg-white/5 hover:text-fg disabled:opacity-30"
                                    >
                                      <ArrowUp className="h-3.5 w-3.5" />
                                    </button>
                                    <button
                                      type="button"
                                      aria-label={`Move ${sectionLabel(section.type)} down`}
                                      disabled={index === pageDetail.sections.length - 1 || sectionBusyId !== null}
                                      onClick={() => void moveSection(index, 1)}
                                      className="grid h-7 w-7 place-items-center rounded-md text-faint hover:bg-white/5 hover:text-fg disabled:opacity-30"
                                    >
                                      <ArrowDown className="h-3.5 w-3.5" />
                                    </button>
                                    <button
                                      type="button"
                                      aria-label={`Remove ${sectionLabel(section.type)}`}
                                      disabled={sectionBusyId !== null}
                                      onClick={() => void deleteSection(section)}
                                      className="grid h-7 w-7 place-items-center rounded-md text-faint hover:bg-white/5 hover:text-brand disabled:opacity-30"
                                    >
                                      <Trash2 className="h-3.5 w-3.5" />
                                    </button>
                                  </div>
                                  {open ? (
                                    <div className="border-t border-white/[0.06] p-3">
                                      <SectionEditor
                                        section={section}
                                        saving={savingSectionId === section.id}
                                        onSave={(data) => saveSection(section.id, data)}
                                      />
                                    </div>
                                  ) : null}
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </>
                    ) : null}
                  </>
                )}
              </div>
            ) : null}
          </div>
        </div>

        <div className="lg:sticky lg:top-20 lg:self-start">
          <div className="rounded-2xl border border-white/[0.08] bg-surface/60">
            <div className="flex items-center justify-between gap-3 border-b border-white/[0.06] px-4 py-3">
              <div>
                <p className="text-sm font-semibold text-fg">Live preview</p>
                <p className="text-[11px] text-faint">Draft preview — updates when you save a section.</p>
              </div>
              <StatusPill status={statusText} />
            </div>
            <div className="p-4">
              {pages.length > 0 ? (
                <div className="mb-3 flex items-center gap-2">
                  <span className="text-xs text-faint">Page</span>
                  <select
                    className="h-8 flex-1 rounded-lg border border-white/[0.08] bg-white/[0.03] px-2 text-xs text-fg focus:border-white/20 focus:outline-none"
                    value={selectedPageId ?? ""}
                    onChange={(e) => setSelectedPageId(e.target.value || null)}
                  >
                    {pages.map((page) => (
                      <option key={page.id} value={page.id}>{page.title}</option>
                    ))}
                  </select>
                </div>
              ) : null}
              <div className="max-h-[680px] overflow-y-auto">
                <SitePreview
                  site={{ ...site, templateKey: draft.templateKey, theme: draft.theme, settings: draft.settings }}
                  brandName={draft.settings.name ?? brandName}
                  pages={pages}
                  page={previewPage}
                />
              </div>
              {!previewPage ? (
                <p className="mt-3 text-xs text-faint">
                  Create a page and add sections to see a live draft preview.
                </p>
              ) : null}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function ColorInput({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  return (
    <div className="flex items-center gap-2 rounded-lg border border-white/[0.08] bg-white/[0.03] p-1 pl-2 focus-within:border-white/20">
      <input
        type="color"
        aria-label="Pick colour"
        value={/^#[0-9a-f]{6}$/i.test(value) ? value : "#000000"}
        onChange={(e) => onChange(e.target.value)}
        className="h-7 w-7 shrink-0 cursor-pointer rounded border-0 bg-transparent p-0"
      />
      <input
        className="h-8 min-w-0 flex-1 bg-transparent text-xs uppercase text-fg focus:outline-none"
        value={value}
        maxLength={7}
        onChange={(e) => onChange(e.target.value)}
        spellCheck={false}
      />
    </div>
  );
}
