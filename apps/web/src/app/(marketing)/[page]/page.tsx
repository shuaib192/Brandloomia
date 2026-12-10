import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CalendarDays } from "lucide-react";
import { SiteHeader } from "@/components/site-header";
import { SiteFooter } from "@/components/site-footer";
import { Button, Container, Eyebrow } from "@/components/ui";
import { FAQ } from "@/components/marketing/faq";
import { ContactForm } from "@/components/marketing/contact-form";
import { INFO_PAGES } from "@/lib/info-pages";

const anchor = (value: string) =>
  value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");

export function generateStaticParams() {
  return Object.keys(INFO_PAGES).map((page) => ({ page }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ page: string }>;
}): Promise<Metadata> {
  const { page } = await params;
  const info = INFO_PAGES[page];
  return info ? { title: info.title, description: info.intro } : {};
}

export default async function InfoPage({ params }: { params: Promise<{ page: string }> }) {
  const { page } = await params;
  const info = INFO_PAGES[page];
  if (!info) notFound();

  return (
    <div>
      <SiteHeader />
      <main>
        <section className="relative overflow-hidden border-b border-white/[0.06]">
          <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(60%_60%_at_50%_0%,rgba(217,90,48,0.14),transparent_70%)]" />
          <Container className="relative max-w-5xl pb-14 pt-32 sm:pt-36">
            <Eyebrow>{info.eyebrow}</Eyebrow>
            <h1 className="mt-5 max-w-3xl text-balance text-4xl font-semibold leading-[1.08] tracking-tight text-fg sm:text-5xl">
              {info.title}
            </h1>
            <p className="mt-4 max-w-2xl text-pretty text-lg leading-relaxed text-muted">
              {info.intro}
            </p>
            {info.updated ? (
              <p className="mt-6 inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.03] px-3 py-1 text-xs text-faint">
                <CalendarDays className="h-3.5 w-3.5" />
                Last updated {info.updated}
              </p>
            ) : null}

            {info.stats ? (
              <div className="mt-10 grid grid-cols-2 gap-3 sm:grid-cols-4">
                {info.stats.map((s) => (
                  <div
                    key={s.label}
                    className="rounded-xl border border-white/[0.08] bg-surface/50 p-4"
                  >
                    <p className="text-2xl font-semibold tracking-tight text-fg">{s.value}</p>
                    <p className="mt-0.5 text-xs text-faint">{s.label}</p>
                  </div>
                ))}
              </div>
            ) : null}
          </Container>
        </section>

        <Container className="max-w-5xl py-14">
          <div className="grid gap-12 lg:grid-cols-[210px_1fr]">
            <aside className="hidden lg:block">
              <div className="sticky top-28">
                <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-faint">
                  On this page
                </p>
                <nav className="mt-3 space-y-0.5">
                  {info.contactChannels ? (
                    <a
                      href="#channels"
                      className="block rounded-md px-2 py-1.5 text-[13px] text-muted transition-colors hover:text-fg"
                    >
                      Contact options
                    </a>
                  ) : null}
                  {info.services ? (
                    <a
                      href="#services"
                      className="block rounded-md px-2 py-1.5 text-[13px] text-muted transition-colors hover:text-fg"
                    >
                      Service status
                    </a>
                  ) : null}
                  {info.sections.map((s) => (
                    <a
                      key={s.h}
                      href={`#${anchor(s.h)}`}
                      className="block rounded-md px-2 py-1.5 text-[13px] text-muted transition-colors hover:text-fg"
                    >
                      {s.h}
                    </a>
                  ))}
                </nav>
              </div>
            </aside>

            <div className="min-w-0 max-w-2xl">
              {info.contactChannels ? (
                <div id="channels" className="mb-10 grid scroll-mt-28 gap-3 sm:grid-cols-2">
                  {info.contactChannels.map((c) => (
                    <div
                      key={c.email}
                      className="rounded-xl border border-white/[0.08] bg-surface/50 p-4"
                    >
                      <p className="text-xs text-faint">{c.label}</p>
                      <a
                        href={`mailto:${c.email}`}
                        className="mt-1 block text-sm font-medium text-fg transition-colors hover:text-brand-2"
                      >
                        {c.email}
                      </a>
                      <p className="mt-1 text-xs leading-relaxed text-muted">{c.note}</p>
                    </div>
                  ))}
                </div>
              ) : null}

              {info.services ? (
                <div id="services" className="mb-10 grid scroll-mt-28 gap-3 sm:grid-cols-2">
                  {info.services.map((s) => (
                    <div
                      key={s.name}
                      className="rounded-xl border border-white/[0.08] bg-surface/50 p-4"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-medium text-fg">{s.name}</span>
                        <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-lime">
                          <span className="h-1.5 w-1.5 rounded-full bg-lime" />
                          Operational
                        </span>
                      </div>
                      <div className="mt-3 flex h-8 items-end gap-[3px]">
                        {s.bars.map((v, i) => (
                          <span
                            key={i}
                            className="flex-1 rounded-sm"
                            style={{
                              height: `${Math.round(20 + v * 80)}%`,
                              background: v >= 1 ? "rgba(169,192,122,0.7)" : "rgba(233,153,63,0.85)",
                            }}
                          />
                        ))}
                      </div>
                      <div className="mt-2 flex items-center justify-between text-[10px] text-faint">
                        <span>30 days ago</span>
                        <span>{s.uptime} uptime</span>
                      </div>
                    </div>
                  ))}
                </div>
              ) : null}

              <div className="space-y-8">
                {info.sections.map((s) => (
                  <section
                    key={s.h}
                    id={anchor(s.h)}
                    className="scroll-mt-28 border-t border-white/[0.06] pt-8 first:border-t-0 first:pt-0"
                  >
                    <h2 className="text-lg font-semibold tracking-tight text-fg">{s.h}</h2>
                    {s.body ? <p className="mt-2 leading-relaxed text-muted">{s.body}</p> : null}
                    {s.bullets ? (
                      <ul className="mt-3 space-y-2">
                        {s.bullets.map((b) => (
                          <li key={b} className="flex gap-2.5 text-sm leading-relaxed text-muted">
                            <span className="mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full bg-brand-2/80" />
                            <span>{b}</span>
                          </li>
                        ))}
                      </ul>
                    ) : null}
                  </section>
                ))}
              </div>

              {info.faq ? (
                <div className="mt-12">
                  <h2 className="mb-4 text-lg font-semibold tracking-tight text-fg">
                    Frequently asked
                  </h2>
                  <FAQ items={info.faq} />
                </div>
              ) : null}

              {info.showContactForm ? (
                <div className="mt-12">
                  <ContactForm />
                </div>
              ) : null}

              {info.cta ? (
                <div className="mt-12 overflow-hidden rounded-2xl border border-white/[0.08] bg-[linear-gradient(135deg,rgba(217,90,48,0.18),rgba(233,153,63,0.05))] p-6 sm:p-8">
                  <h2 className="text-xl font-semibold tracking-tight text-fg">{info.cta.title}</h2>
                  <p className="mt-2 max-w-lg text-sm leading-relaxed text-muted">{info.cta.body}</p>
                  <div className="mt-5">
                    <Button href={info.cta.href}>{info.cta.label}</Button>
                  </div>
                </div>
              ) : null}
            </div>
          </div>
        </Container>
      </main>
      <SiteFooter />
    </div>
  );
}
