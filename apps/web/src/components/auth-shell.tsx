import Link from "next/link";
import type { ReactNode } from "react";
import { ArrowLeft, Check } from "lucide-react";
import { BrandMark } from "@/components/ui";

const perks = [
  "Live in minutes — no code, ever",
  "Beautiful templates that convert",
  "Build your website by chatting with AI",
  "Free for 30 days. No card required.",
];

export function AuthShell({
  title,
  subtitle,
  children,
  footer,
}: {
  title: string;
  subtitle: string;
  children: ReactNode;
  footer: ReactNode;
}) {
  return (
    <div className="grid min-h-svh lg:grid-cols-2">
      <aside className="relative hidden flex-col justify-between overflow-hidden border-r border-white/[0.08] p-10 lg:flex xl:p-14">
        <div aria-hidden className="pointer-events-none absolute inset-0 -z-10">
          <div className="absolute inset-0 bg-[linear-gradient(160deg,rgba(217,90,48,0.26),rgba(233,153,63,0.14)_45%,transparent_70%)]" />
          <div className="absolute inset-0 bg-grid mask-radial opacity-40" />
          <div className="absolute -left-24 top-1/4 h-72 w-72 animate-float rounded-full bg-brand-2/20 blur-3xl" />
          <div className="absolute -bottom-24 right-0 h-72 w-72 animate-float-slow rounded-full bg-brand/20 blur-3xl" />
        </div>

        <Link href="/" className="relative flex items-center gap-2.5">
          <BrandMark />
          <span className="text-[1.05rem] font-semibold tracking-tight text-fg">
            Brandloomia
          </span>
        </Link>

        <div className="relative max-w-md">
          <h1 className="text-balance text-4xl font-semibold leading-[1.1] tracking-tight text-fg xl:text-[2.75rem]">
            Build the website your{" "}
            <span className="font-serif italic">business deserves.</span>
          </h1>
          <ul className="mt-8 space-y-3.5">
            {perks.map((p) => (
              <li key={p} className="flex items-center gap-3 text-sm text-fg/85">
                <span className="grid h-5 w-5 shrink-0 place-items-center rounded-full bg-lime/15 text-lime">
                  <Check className="h-3 w-3" />
                </span>
                {p}
              </li>
            ))}
          </ul>
        </div>

        <figure className="relative max-w-sm rounded-2xl border border-white/10 bg-white/[0.04] p-5 backdrop-blur">
          <blockquote className="text-sm leading-relaxed text-fg/85">
            &ldquo;I launched my boutique in an afternoon. It looks better than sites
            businesses pay agencies thousands for.&rdquo;
          </blockquote>
          <figcaption className="mt-4 flex items-center gap-3">
            <span className="grid h-9 w-9 place-items-center rounded-full bg-[linear-gradient(135deg,#d95a30,#e9993f)] text-xs font-semibold text-white">
              FA
            </span>
            <div>
              <p className="text-sm font-semibold text-fg">Funmi A.</p>
              <p className="text-xs text-faint">Founder, Lush Lagos</p>
            </div>
          </figcaption>
        </figure>
      </aside>

      <div className="relative flex flex-col">
        <div className="flex items-center justify-between px-5 py-5 sm:px-8">
          <Link href="/" className="flex items-center gap-2.5 lg:hidden">
            <BrandMark />
            <span className="text-[1.05rem] font-semibold tracking-tight text-fg">
              Brandloomia
            </span>
          </Link>
          <Link
            href="/"
            className="ml-auto inline-flex items-center gap-1.5 text-sm text-muted transition-colors hover:text-fg"
          >
            <ArrowLeft className="h-4 w-4" />
            Back home
          </Link>
        </div>

        <main id="main-content" className="flex flex-1 items-center justify-center px-5 pb-16 pt-4 sm:px-8">
          <div className="w-full max-w-sm">
            <h2 className="text-2xl font-semibold tracking-tight text-fg">{title}</h2>
            <p className="mt-2 text-sm leading-relaxed text-muted">{subtitle}</p>
            <div className="mt-8">{children}</div>
            <p className="mt-6 text-center text-sm text-muted">{footer}</p>
          </div>
        </main>
      </div>
    </div>
  );
}
