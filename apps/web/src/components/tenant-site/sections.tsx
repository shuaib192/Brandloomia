// Renderers for the section library (SITE-2). The three templates share them: Classic is the
// default, and `in-data-[template=…]` classes restyle it for Storefront and Creative.
import type { ReactNode } from "react";
import type { LivePostSummary, LiveSnapshot, SectionType, sectionRegistry } from "@brandloomia/shared";
import { ContactForm } from "./contact-form";
import { HeroSlider } from "./hero-slider";
import { CtaLink, hrefFor, Picture, Prose } from "./parts";

type Data<T extends SectionType> = (typeof sectionRegistry)[T]["schema"]["_output"];
export interface Context { site: LiveSnapshot; posts: LivePostSummary[]; brand: string; preview?: boolean }

const wrap = "mx-auto w-full max-w-6xl px-5 sm:px-8";
const display = "[font-family:var(--heading)] tracking-tight text-balance";
const card = "rounded-3xl border border-neutral-200/80 bg-white p-7 transition duration-300 hover:-translate-y-1 hover:shadow-2xl hover:shadow-neutral-900/10 in-data-[template=storefront]:rounded-xl in-data-[template=storefront]:p-5 in-data-[template=creative]:rounded-none in-data-[template=creative]:border-0 in-data-[template=creative]:border-t-2 in-data-[template=creative]:border-neutral-900 in-data-[template=creative]:bg-transparent";

function Block({ heading, intro, tinted, children }: { heading?: string | undefined; intro?: string | undefined; tinted?: boolean; children: ReactNode }) {
  return (
    <section className={`py-20 sm:py-28 in-data-[template=storefront]:py-14 in-data-[template=creative]:py-28 in-data-[template=creative]:sm:py-36 ${tinted ? "bg-neutral-50 in-data-[template=creative]:bg-transparent" : ""}`}>
      <div className={wrap}>
        {heading ? (
          <header className="mb-12 max-w-2xl">
            <span aria-hidden className="mb-5 block h-1 w-12 rounded-full bg-(--p)" />
            <h2 className={`${display} text-3xl font-semibold sm:text-[2.75rem] sm:leading-[1.1]`}>{heading}</h2>
            {intro ? <p className="mt-4 text-lg text-neutral-600">{intro}</p> : null}
          </header>
        ) : null}
        {children}
      </div>
    </section>
  );
}

const grid = "grid gap-5 sm:grid-cols-2 lg:grid-cols-3";

function Hero({ data, ctx, first }: { data: Data<"hero">; ctx: Context; first: boolean }) {
  const Title = first ? "h1" : "h2";
  // Storefront: a bold colour band. Creative: oversized, left-aligned type. A slide with a
  // picture becomes a full-width banner with the words over it, in every design.
  const look = ctx.site.templateKey;
  const align = look === "classic" ? "mx-auto max-w-3xl text-center" : look === "creative" ? "max-w-5xl" : "max-w-2xl";
  const slides = data.slides.map((slide, index) => {
    const banner = Boolean(slide.image && ctx.site.media[slide.image.mediaId]);
    return (
      <div
        key={index}
        className={`relative flex w-full items-center overflow-hidden ${banner ? "min-h-[32rem] bg-neutral-900 text-white sm:min-h-[40rem]" : "in-data-[template=storefront]:bg-(--p) in-data-[template=storefront]:text-(--on-p)"}`}
      >
        {banner ? (
          <>
            <Picture id={slide.image?.mediaId} alt={slide.image?.alt} site={ctx.site} eager={index === 0} sizes="100vw" className="absolute inset-0 h-full w-full object-cover" />
            <div aria-hidden className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/45 to-black/25" />
          </>
        ) : look === "storefront" ? (
          <div aria-hidden className="pointer-events-none absolute inset-0 bg-[radial-gradient(70%_90%_at_90%_0%,rgba(255,255,255,0.22),transparent),radial-gradient(60%_80%_at_0%_100%,rgba(0,0,0,0.28),transparent)]" />
        ) : (
          <div aria-hidden className="pointer-events-none absolute inset-0 in-data-[template=creative]:hidden in-data-[template=storefront]:hidden [mask-image:linear-gradient(to_bottom,black_55%,transparent)] bg-[radial-gradient(60%_70%_at_85%_10%,color-mix(in_srgb,var(--p)_22%,transparent),transparent),radial-gradient(50%_60%_at_0%_100%,color-mix(in_srgb,var(--s)_14%,transparent),transparent)]" />
        )}
        <div className={`${wrap} relative py-20 sm:py-32`}>
          <div className={align}>
            <Title className={`${display} text-[2.6rem] font-bold leading-[1.04] sm:text-6xl lg:text-7xl in-data-[template=creative]:font-medium in-data-[template=creative]:lg:text-[6.5rem]`}>{slide.heading}</Title>
            {slide.subheading ? <p className="mt-6 max-w-2xl text-lg leading-relaxed opacity-85 sm:text-xl in-data-[template=classic]:mx-auto">{slide.subheading}</p> : null}
            {slide.cta ? <div className="mt-9"><CtaLink variant={banner || look === "storefront" ? "light" : undefined} label={slide.cta.label} href={hrefFor(slide.cta.href, ctx.site)} /></div> : null}
          </div>
        </div>
      </div>
    );
  });
  return <section>{slides.length > 1 ? <HeroSlider slides={slides} /> : slides}</section>;
}

function About({ data, ctx }: { data: Data<"about">; ctx: Context }) {
  const hasImage = Boolean(data.image && ctx.site.media[data.image.mediaId]);
  return (
    <section className="py-20 sm:py-28">
      <div className={`${wrap} grid items-center gap-12 ${hasImage ? "lg:grid-cols-2 lg:gap-20" : "lg:grid-cols-[1fr_1.4fr]"}`}>
        {hasImage ? <Picture id={data.image?.mediaId} alt={data.image?.alt} site={ctx.site} className={`aspect-[4/3] w-full rounded-[2rem] object-cover ${data.imagePosition === "right" ? "lg:order-2" : ""}`} /> : null}
        <div className={hasImage ? "" : "contents"}>
          <div>
            <span aria-hidden className="mb-5 block h-1 w-12 rounded-full bg-(--p)" />
            {data.heading ? <h2 className={`${display} text-3xl font-semibold sm:text-[2.75rem] sm:leading-[1.1]`}>{data.heading}</h2> : null}
          </div>
          <div className={hasImage ? "mt-6" : ""}>
            <Prose doc={data.body} className="text-lg text-neutral-700" />
            {data.cta ? <div className="mt-8"><CtaLink label={data.cta.label} href={hrefFor(data.cta.href, ctx.site)} /></div> : null}
          </div>
        </div>
      </div>
    </section>
  );
}

function Services({ data, ctx }: { data: Data<"services">; ctx: Context }) {
  const items = data.source === "inline"
    ? data.items.map((item) => ({ title: item.title, text: item.description, image: item.image?.mediaId }))
    : ctx.site.content.services.slice(0, data.limit).map((item) => ({ title: item.name, text: item.summary, image: item.imageId }));
  if (items.length === 0) return null;
  return (
    <Block heading={data.heading} intro={data.intro} tinted>
      <ul className={grid}>
        {items.map((item, index) => (
          <li key={index} className={card}>
            <Picture id={item.image} site={ctx.site} className="mb-6 aspect-[4/3] w-full rounded-2xl object-cover" />
            <span className="text-sm font-semibold tabular-nums text-neutral-400">{String(index + 1).padStart(2, "0")}</span>
            <h3 className={`${display} mt-2 text-xl font-semibold`}>{item.title}</h3>
            {item.text ? <p className="mt-3 leading-relaxed text-neutral-600">{item.text}</p> : null}
          </li>
        ))}
      </ul>
    </Block>
  );
}

function Portfolio({ data, ctx }: { data: Data<"portfolio">; ctx: Context }) {
  const items = ctx.site.content.portfolio.filter((item) => !data.categoryId || item.categoryId === data.categoryId).slice(0, data.limit);
  if (items.length === 0) return null;
  return (
    <Block heading={data.heading} intro={data.intro}>
      <ul className={ctx.site.templateKey === "creative" ? "grid gap-10 sm:grid-cols-2" : grid}>
        {items.map((item) => (
          <li key={item.id} className="group">
            <div className="overflow-hidden rounded-3xl bg-neutral-100">
              <Picture id={item.coverImageId} alt={item.title} site={ctx.site} className="aspect-[4/5] w-full object-cover transition duration-500 group-hover:scale-105" />
            </div>
            <h3 className={`${display} mt-4 text-lg font-semibold`}>{item.title}</h3>
            {item.summary ? <p className="mt-1 text-neutral-600">{item.summary}</p> : null}
          </li>
        ))}
      </ul>
    </Block>
  );
}

function Team({ data, ctx }: { data: Data<"team">; ctx: Context }) {
  const items = ctx.site.content.team.slice(0, data.limit);
  if (items.length === 0) return null;
  return (
    <Block heading={data.heading} intro={data.intro}>
      <ul className="grid grid-cols-2 gap-6 lg:grid-cols-4">
        {items.map((item) => (
          <li key={item.id}>
            <Picture id={item.photoId} alt={item.name} site={ctx.site} className="aspect-square w-full rounded-3xl object-cover" />
            <h3 className="mt-4 font-semibold">{item.name}</h3>
            {item.role ? <p className="text-sm text-neutral-500">{item.role}</p> : null}
            {item.bio ? <p className="mt-2 text-sm text-neutral-600">{item.bio}</p> : null}
          </li>
        ))}
      </ul>
    </Block>
  );
}

function Testimonials({ data, ctx }: { data: Data<"testimonials">; ctx: Context }) {
  const items = ctx.site.content.testimonials.slice(0, data.limit);
  if (items.length === 0) return null;
  const slider = data.layout === "carousel";
  return (
    <Block heading={data.heading} tinted>
      <ul className={slider ? "flex snap-x snap-mandatory gap-5 overflow-x-auto pb-4" : grid}>
        {items.map((item) => (
          <li key={item.id} className={`${card} ${slider ? "w-[85%] shrink-0 snap-start sm:w-[420px]" : ""}`}>
            <figure className="flex h-full flex-col justify-between gap-6">
              <blockquote className="text-lg leading-relaxed">“{item.quote}”</blockquote>
              <figcaption className="text-sm">
                <span className="block font-semibold">{item.authorName}</span>
                <span className="text-neutral-500">{[item.authorTitle, item.company].filter(Boolean).join(", ")}</span>
              </figcaption>
            </figure>
          </li>
        ))}
      </ul>
    </Block>
  );
}

function Faq({ data, ctx }: { data: Data<"faq">; ctx: Context }) {
  const items = ctx.site.content.faqs.slice(0, data.limit);
  if (items.length === 0) return null;
  return (
    <Block heading={data.heading} intro={data.intro}>
      <div className="max-w-3xl divide-y divide-neutral-200 border-y border-neutral-200">
        {items.map((item) => (
          <details key={item.id} className="group py-5">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-lg font-medium">
              {item.question}
              <span aria-hidden className="text-2xl text-neutral-400 transition group-open:rotate-45">+</span>
            </summary>
            <Prose doc={item.answer} className="mt-3 text-neutral-600" />
          </details>
        ))}
      </div>
    </Block>
  );
}

// No contact-form endpoint exists yet, so visitors get direct links, not a form that goes nowhere.
function Contact({ data, ctx }: { data: Data<"contact">; ctx: Context }) {
  const { contact } = ctx.site.settings;
  const rows = data.showDetails
    ? [
        { label: "Email", value: contact.email, href: `mailto:${contact.email}` },
        { label: "Phone", value: contact.phone, href: `tel:${contact.phone}` },
        { label: "WhatsApp", value: contact.whatsapp, href: `https://wa.me/${contact.whatsapp?.replace(/\D/g, "")}` },
        { label: "Visit", value: contact.address, href: undefined },
      ].filter((row) => row.value)
    : [];
  return (
    <Block heading={data.heading} intro={data.intro}>
      {rows.length > 0 ? (
        <dl className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {rows.map((row) => (
            <div key={row.label} className={card}>
              <dt className="text-sm text-neutral-500">{row.label}</dt>
              <dd className="mt-2 break-words font-semibold">{row.href ? <a href={row.href}>{row.value}</a> : row.value}</dd>
            </div>
          ))}
        </dl>
      ) : null}
      {data.showForm ? <div className={rows.length > 0 ? "mt-12" : ""}><ContactForm preview={ctx.preview ?? false} /></div> : null}
      {data.mapQuery ? <iframe title="Map" loading="lazy" className="mt-8 h-80 w-full rounded-3xl border-0" src={`https://www.google.com/maps?q=${encodeURIComponent(data.mapQuery)}&output=embed`} /> : null}
    </Block>
  );
}

function Cta({ data, ctx }: { data: Data<"cta">; ctx: Context }) {
  return (
    <section className="py-12 sm:py-20">
      <div className={wrap}>
        <div className="relative overflow-hidden rounded-[2rem] bg-(--s) px-7 py-16 text-center text-(--on-s) sm:px-16 sm:py-24">
          <div aria-hidden className="absolute inset-0 bg-[radial-gradient(70%_100%_at_100%_0%,color-mix(in_srgb,var(--p)_55%,transparent),transparent)]" />
          <div className="relative mx-auto max-w-2xl">
            <h2 className={`${display} text-3xl font-semibold sm:text-5xl`}>{data.heading}</h2>
            {data.text ? <p className="mt-4 text-lg opacity-85">{data.text}</p> : null}
            <div className="mt-9"><CtaLink variant="light" label={data.button.label} href={hrefFor(data.button.href, ctx.site)} /></div>
          </div>
        </div>
      </div>
    </section>
  );
}

function BlogList({ data, ctx }: { data: Data<"blog-list">; ctx: Context }) {
  const posts = ctx.posts.filter((post) => !data.categoryId || post.categoryId === data.categoryId).slice(0, data.limit);
  if (posts.length === 0) return null;
  return (
    <Block heading={data.heading}>
      <ul className={grid}>
        {posts.map((post) => (
          <li key={post.id} className={card}>
            <a href={`/blog/${post.slug}`} className="block">
              <Picture id={post.coverImageId} site={{ ...ctx.site, media: post.media }} className="mb-5 aspect-video w-full rounded-2xl object-cover" />
              <h3 className={`${display} text-xl font-semibold`}>{post.title}</h3>
              {post.excerpt ? <p className="mt-2 text-neutral-600">{post.excerpt}</p> : null}
            </a>
          </li>
        ))}
      </ul>
    </Block>
  );
}

export function Section({ type, data, ctx, first }: { type: SectionType; data: unknown; ctx: Context; first: boolean }) {
  // The snapshot was validated against these schemas when it was published.
  switch (type) {
    case "hero": return <Hero data={data as Data<"hero">} ctx={ctx} first={first} />;
    case "about": return <About data={data as Data<"about">} ctx={ctx} />;
    case "services": return <Services data={data as Data<"services">} ctx={ctx} />;
    case "portfolio": return <Portfolio data={data as Data<"portfolio">} ctx={ctx} />;
    case "team": return <Team data={data as Data<"team">} ctx={ctx} />;
    case "testimonials": return <Testimonials data={data as Data<"testimonials">} ctx={ctx} />;
    case "faq": return <Faq data={data as Data<"faq">} ctx={ctx} />;
    case "contact": return <Contact data={data as Data<"contact">} ctx={ctx} />;
    case "cta": return <Cta data={data as Data<"cta">} ctx={ctx} />;
    case "blog-list": return <BlogList data={data as Data<"blog-list">} ctx={ctx} />;
    case "product-grid": return null; // waits for the shop API
  }
}
