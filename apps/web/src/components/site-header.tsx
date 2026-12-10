"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { Menu, X, ArrowUpRight } from "lucide-react";
import { Button, Logo } from "@/components/ui";
import { cn } from "@/lib/utils";

const links = [
  { label: "Features", href: "/#features" },
  { label: "Templates", href: "/#templates" },
  { label: "Pricing", href: "/#pricing" },
  { label: "About", href: "/about" },
  { label: "FAQ", href: "/#faq" },
];

export function SiteHeader() {
  const pathname = usePathname();
  const [scrolled, setScrolled] = useState(false);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 12);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  return (
    <header className="fixed inset-x-0 top-0 z-50">
      <div
        className={cn(
          "mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-3 transition-all duration-300 sm:px-6",
          scrolled ? "mt-2" : "mt-3 sm:mt-5",
        )}
      >
        <div
          className={cn(
            "flex w-full items-center justify-between gap-4 rounded-2xl px-3 py-2 transition-all duration-300 sm:px-4",
            scrolled
              ? "border border-white/10 bg-bg/70 shadow-[0_10px_40px_-20px_rgba(0,0,0,0.9)] backdrop-blur-xl"
              : "border border-transparent bg-transparent",
          )}
        >
          <Link href="/" aria-label="Brandloomia home" className="shrink-0">
            <Logo />
          </Link>

          <nav aria-label="Primary" className="hidden items-center gap-1 md:flex">
            {links.map((l) => (
              <Link
                key={l.href}
                href={l.href}
                aria-current={pathname === l.href ? "page" : undefined}
                className={cn(
                  "rounded-full px-3.5 py-2 text-sm font-medium transition-colors",
                  pathname === l.href
                    ? "bg-white/[0.06] text-fg"
                    : "text-muted hover:text-fg",
                )}
              >
                {l.label}
              </Link>
            ))}
          </nav>

          <div className="hidden items-center gap-2 md:flex">
            <Button href="/login" variant="ghost" size="sm">
              Log in
            </Button>
            <Button href="/signup" size="sm">
              Start free
              <ArrowUpRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
            </Button>
          </div>

          <button
            onClick={() => setOpen((v) => !v)}
            className="grid h-10 w-10 place-items-center rounded-xl border border-white/10 bg-white/[0.04] text-fg md:hidden"
            aria-label="Toggle menu"
            aria-expanded={open}
          >
            {open ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {/* Mobile sheet */}
      <div
        className={cn(
          "mx-4 overflow-hidden rounded-2xl border border-white/10 bg-bg/95 backdrop-blur-xl transition-all duration-300 md:hidden",
          open ? "max-h-96 opacity-100" : "pointer-events-none max-h-0 border-transparent opacity-0",
        )}
      >
        <div className="flex flex-col gap-1 p-3">
          {links.map((l) => (
            <Link
              key={l.href}
              href={l.href}
              onClick={() => setOpen(false)}
              aria-current={pathname === l.href ? "page" : undefined}
              className={cn(
                "rounded-xl px-3 py-2.5 text-sm font-medium",
                pathname === l.href
                  ? "bg-white/[0.06] text-fg"
                  : "text-muted hover:bg-white/5 hover:text-fg",
              )}
            >
              {l.label}
            </Link>
          ))}
          <div className="mt-1 grid grid-cols-2 gap-2">
            <Button href="/login" variant="secondary" size="sm" className="w-full">
              Log in
            </Button>
            <Button href="/signup" size="sm" className="w-full">
              Start free
            </Button>
          </div>
        </div>
      </div>
    </header>
  );
}
