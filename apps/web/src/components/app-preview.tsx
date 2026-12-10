import {
  Check,
  ChevronDown,
  Image as ImageIcon,
  Layers,
  LayoutTemplate,
  Lock,
  MousePointerClick,
  Palette,
  Plus,
  Rocket,
  Settings2,
  ShoppingBag,
  Sparkles,
  Type,
} from "lucide-react";
import { cn } from "@/lib/utils";

const pages = [
  { name: "Home", active: true },
  { name: "About", active: false },
  { name: "Shop", active: false },
  { name: "Bookings", active: false },
  { name: "Contact", active: false },
];

const sections = [
  { name: "Hero", icon: Sparkles },
  { name: "Products", icon: ShoppingBag },
  { name: "About", icon: Type },
  { name: "Gallery", icon: ImageIcon },
];

const swatches = ["#d95a30", "#e9993f", "#8faa68", "#e9b45a", "#a9c07a"];

export function AppPreview({ className }: { className?: string }) {
  return (
    <div className={cn("relative", className)}>
      {/* Ambient glow behind the window */}
      <div
        aria-hidden
        className="pointer-events-none absolute -inset-x-10 -top-10 bottom-0 -z-10 animate-pulse-glow rounded-[40%] bg-[radial-gradient(closest-side,rgba(217,90,48,0.35),rgba(233,153,63,0.20)_45%,transparent_80%)] blur-2xl"
      />

      <div className="relative rounded-2xl border border-white/10 bg-gradient-to-b from-white/[0.06] to-white/[0.01] p-1.5 shadow-[0_40px_120px_-30px_rgba(0,0,0,0.9)]">
        <div className="overflow-hidden rounded-[14px] bg-surface ring-1 ring-black/40">
          {/* Browser chrome */}
          <div className="flex items-center gap-3 border-b border-white/[0.07] bg-[#120d0a] px-4 py-2.5">
            <div className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-[#ff5f57]" />
              <span className="h-2.5 w-2.5 rounded-full bg-[#febc2e]" />
              <span className="h-2.5 w-2.5 rounded-full bg-[#28c840]" />
            </div>
            <div className="mx-auto flex w-full max-w-sm items-center gap-2 rounded-md border border-white/[0.06] bg-black/40 px-3 py-1 text-[11px] text-faint">
              <Lock className="h-3 w-3 text-lime/80" />
              <span className="truncate">ada-bakery.brandloomia.com</span>
            </div>
            <div className="hidden items-center gap-2 sm:flex">
              <Rocket className="h-3.5 w-3.5 text-faint" />
            </div>
          </div>

          {/* Builder body */}
          <div className="grid grid-cols-1 md:grid-cols-[170px_1fr] lg:grid-cols-[170px_1fr_190px]">
            {/* Left: pages & sections */}
            <div className="hidden border-r border-white/[0.07] bg-[#100b08] p-3 md:block">
              <div className="mb-4 flex items-center gap-2 rounded-lg border border-white/[0.06] bg-white/[0.02] p-1.5">
                <span className="grid h-6 w-6 place-items-center rounded-md bg-[linear-gradient(135deg,#d95a30,#e9993f)] text-[10px] font-bold text-white">
                  A
                </span>
                <span className="truncate text-[11px] font-medium text-fg">Ada&apos;s Bakery</span>
                <ChevronDown className="ml-auto h-3 w-3 text-faint" />
              </div>

              <p className="mb-1.5 px-1 text-[9px] font-semibold uppercase tracking-[0.16em] text-faint">
                Pages
              </p>
              <ul className="mb-4 space-y-0.5">
                {pages.map((p) => (
                  <li
                    key={p.name}
                    className={cn(
                      "flex items-center gap-2 rounded-md px-2 py-1.5 text-[11px]",
                      p.active
                        ? "bg-white/[0.07] text-fg"
                        : "text-muted hover:bg-white/[0.04]",
                    )}
                  >
                    <span
                      className={cn(
                        "h-1.5 w-1.5 rounded-full",
                        p.active ? "bg-brand-2" : "bg-white/20",
                      )}
                    />
                    {p.name}
                  </li>
                ))}
                <li className="flex items-center gap-2 rounded-md px-2 py-1.5 text-[11px] text-faint">
                  <Plus className="h-3 w-3" /> Add page
                </li>
              </ul>

              <p className="mb-1.5 px-1 text-[9px] font-semibold uppercase tracking-[0.16em] text-faint">
                Sections
              </p>
              <ul className="space-y-0.5">
                {sections.map((s) => (
                  <li
                    key={s.name}
                    className="flex items-center gap-2 rounded-md px-2 py-1.5 text-[11px] text-muted hover:bg-white/[0.04]"
                  >
                    <s.icon className="h-3 w-3 text-faint" />
                    {s.name}
                  </li>
                ))}
              </ul>
            </div>

            {/* Center: live canvas */}
            <div className="relative bg-[#120d0a] p-3 sm:p-5">
              <div className="mb-2 flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-lime/25 bg-lime/10 px-2 py-0.5 text-[9px] font-semibold text-lime">
                  <Check className="h-2.5 w-2.5" /> Published
                </span>
                <span className="inline-flex items-center gap-1 text-[9px] text-faint">
                  <MousePointerClick className="h-3 w-3" /> Edit live
                </span>
              </div>

              {/* Mini tenant website */}
              <div className="overflow-hidden rounded-xl border border-white/[0.08] bg-[#0a0705] shadow-2xl">
                <div className="flex items-center justify-between border-b border-white/[0.06] px-3 py-2">
                  <span className="text-[10px] font-semibold tracking-tight text-white">
                    ada&apos;s bakery
                  </span>
                  <div className="hidden items-center gap-3 text-[9px] text-white/50 sm:flex">
                    <span>Menu</span>
                    <span>Order</span>
                    <span className="rounded-full bg-brand-2 px-2 py-0.5 text-[8px] font-semibold text-white">
                      Shop
                    </span>
                  </div>
                </div>

                <div className="relative overflow-hidden bg-[radial-gradient(120%_120%_at_10%_0%,#3a1a10_0%,#120d0a_55%,#0a0705_100%)] px-4 py-6 sm:px-6 sm:py-8">
                  <div className="absolute -right-8 -top-8 h-24 w-24 rounded-full bg-brand-2/30 blur-2xl" />
                  <p className="mb-1 text-[9px] font-medium uppercase tracking-[0.22em] text-amber/90">
                    Fresh · Handmade · Daily
                  </p>
                  <h4 className="max-w-[16rem] font-serif text-2xl italic leading-tight text-white sm:text-3xl">
                    Baked fresh, every morning.
                  </h4>
                  <div className="mt-3 flex items-center gap-2">
                    <span className="rounded-full bg-white px-3 py-1 text-[9px] font-semibold text-black">
                      Order now
                    </span>
                    <span className="rounded-full border border-white/25 px-3 py-1 text-[9px] font-medium text-white/80">
                      View menu
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2 p-3">
                  {["Sourdough", "Croissant", "Cinnamon"].map((name, i) => (
                    <div
                      key={name}
                      className="rounded-lg border border-white/[0.06] bg-white/[0.02] p-2"
                    >
                      <div
                        className="mb-2 h-10 rounded-md"
                        style={{
                          background: [
                            "linear-gradient(135deg,#e9993f,#7c2d12)",
                            "linear-gradient(135deg,#d95a30,#7a2e18)",
                            "linear-gradient(135deg,#a9c07a,#4d5f3a)",
                          ][i],
                        }}
                      />
                      <p className="text-[9px] font-medium text-white/90">{name}</p>
                      <p className="text-[8px] text-white/40">₦{["2,500", "1,800", "3,200"][i]}</p>
                    </div>
                  ))}
                </div>
              </div>

              {/* Selection ring hint */}
              <div className="pointer-events-none absolute left-1/2 top-1/2 hidden -translate-x-1/2 -translate-y-1/2 lg:block" />
            </div>

            {/* Right: inspector */}
            <div className="hidden border-l border-white/[0.07] bg-[#100b08] p-3 lg:block">
              <div className="mb-4 flex items-center gap-1.5 text-[11px] font-medium text-fg">
                <Settings2 className="h-3.5 w-3.5 text-faint" /> Theme
              </div>

              <p className="mb-1.5 text-[9px] font-semibold uppercase tracking-[0.16em] text-faint">
                Accent
              </p>
              <div className="mb-4 flex items-center gap-1.5">
                {swatches.map((c, i) => (
                  <span
                    key={c}
                    className={cn(
                      "h-5 w-5 rounded-full ring-2",
                      i === 1 ? "ring-white/80" : "ring-transparent",
                    )}
                    style={{ background: c }}
                  />
                ))}
              </div>

              <p className="mb-1.5 text-[9px] font-semibold uppercase tracking-[0.16em] text-faint">
                Typography
              </p>
              <div className="mb-4 space-y-1.5">
                {[
                  { label: "Sora", active: true },
                  { label: "Instrument", active: false },
                ].map((f) => (
                  <div
                    key={f.label}
                    className={cn(
                      "flex items-center justify-between rounded-md border px-2 py-1.5 text-[10px]",
                      f.active
                        ? "border-white/15 bg-white/[0.06] text-fg"
                        : "border-white/[0.06] text-muted",
                    )}
                  >
                    <span className="inline-flex items-center gap-1.5">
                      <Type className="h-3 w-3 text-faint" /> {f.label}
                    </span>
                    {f.active ? <Check className="h-3 w-3 text-lime" /> : null}
                  </div>
                ))}
              </div>

              <p className="mb-1.5 text-[9px] font-semibold uppercase tracking-[0.16em] text-faint">
                Layout
              </p>
              <div className="mb-4 grid grid-cols-2 gap-1.5">
                <div className="rounded-md border border-white/15 bg-white/[0.06] p-1.5">
                  <div className="space-y-1">
                    <div className="h-1 w-3/4 rounded bg-white/40" />
                    <div className="h-1 w-1/2 rounded bg-white/20" />
                  </div>
                </div>
                <div className="rounded-md border border-white/[0.06] p-1.5">
                  <div className="flex gap-1">
                    <div className="h-4 w-2 rounded bg-white/15" />
                    <div className="h-4 w-2 rounded bg-white/[0.07]" />
                  </div>
                </div>
              </div>

              <button className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-[linear-gradient(100deg,#d95a30,#e9993f)] py-2 text-[10px] font-semibold text-white shadow-lg shadow-brand/30">
                <Rocket className="h-3 w-3" /> Publish changes
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Floating annotation cards */}
      <div className="absolute -left-4 top-1/3 hidden animate-float rounded-xl border border-white/10 bg-surface/90 px-3 py-2 shadow-xl backdrop-blur lg:block">
        <div className="flex items-center gap-2">
          <span className="grid h-7 w-7 place-items-center rounded-lg bg-lime/15 text-lime">
            <LayoutTemplate className="h-3.5 w-3.5" />
          </span>
          <div>
            <p className="text-[10px] font-semibold text-fg">Published in 4 min</p>
            <p className="text-[9px] text-faint">No code required</p>
          </div>
        </div>
      </div>

      <div className="absolute -right-3 bottom-16 hidden animate-float-slow rounded-xl border border-white/10 bg-surface/90 px-3 py-2 shadow-xl backdrop-blur lg:block">
        <div className="flex items-center gap-2">
          <span className="grid h-7 w-7 place-items-center rounded-lg bg-brand/15 text-brand">
            <Layers className="h-3.5 w-3.5" />
          </span>
          <div>
            <p className="text-[10px] font-semibold text-fg">+38% orders</p>
            <p className="text-[9px] text-faint">after switching</p>
          </div>
        </div>
      </div>

      <div className="absolute -bottom-4 left-1/2 hidden -translate-x-1/2 items-center gap-1.5 rounded-full border border-white/10 bg-surface/90 px-3 py-1.5 text-[10px] text-muted shadow-xl backdrop-blur lg:flex">
        <Palette className="h-3 w-3 text-brand-2" /> Fully themeable · Mobile-first
      </div>
    </div>
  );
}
