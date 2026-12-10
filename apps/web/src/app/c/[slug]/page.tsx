import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Globe, Mail, MessageCircle, Phone } from "lucide-react";
import { SaveContact } from "@/components/save-contact";

type VCard = {
  name: string;
  role: string;
  company: string;
  email: string;
  phone: string;
  website: string;
  color: string;
};

const cards: Record<string, VCard> = {
  "ada-obi": {
    name: "Ada Obi",
    role: "Founder",
    company: "Ada's Bakery",
    email: "hello@bakery.com",
    phone: "+2348000000000",
    website: "brandloomia.com",
    color: "linear-gradient(135deg,#d95a30,#e9993f)",
  },
  "tunde-bello": {
    name: "Tunde Bello",
    role: "Head Baker",
    company: "Ada's Bakery",
    email: "tunde@bakery.com",
    phone: "+2348000000001",
    website: "brandloomia.com",
    color: "linear-gradient(135deg,#8faa68,#4d5f3a)",
  },
};

export function generateStaticParams() {
  return Object.keys(cards).map((slug) => ({ slug }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const card = cards[slug];
  return card
    ? {
        title: `${card.name} · Brandloomia card`,
        alternates: { canonical: `/c/${slug}` },
      }
    : {};
}

export default async function DigitalCardPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const card = cards[slug];
  if (!card) notFound();

  const initials = card.name.split(" ").map((p) => p[0]).join("").slice(0, 2);
  const wa = card.phone.replace(/\D/g, "");
  const websiteUrl = card.website.startsWith("http") ? card.website : `https://${card.website}`;

  const actions = [
    { label: "Call", href: `tel:${card.phone}`, icon: Phone },
    { label: "WhatsApp", href: `https://wa.me/${wa}`, icon: MessageCircle },
    { label: "Email", href: `mailto:${card.email}`, icon: Mail },
    { label: "Website", href: websiteUrl, icon: Globe },
  ];

  return (
    <div className="relative grid min-h-svh place-items-center overflow-hidden bg-bg px-5 py-12">
      <div aria-hidden className="pointer-events-none absolute inset-0 -z-10">
        <div className="absolute left-1/2 top-0 h-72 w-72 -translate-x-1/2 rounded-full bg-brand/20 blur-3xl" />
        <div className="absolute bottom-0 right-1/3 h-64 w-64 rounded-full bg-brand-2/15 blur-3xl" />
      </div>

      <main id="main-content" className="w-full max-w-sm overflow-hidden rounded-3xl border border-white/10 bg-surface/70 shadow-2xl backdrop-blur-xl">
        <div className="h-28" style={{ background: card.color }} />
        <div className="px-6 pb-6">
          <div className="-mt-10 grid h-20 w-20 place-items-center rounded-full border-4 border-surface text-xl font-semibold text-white" style={{ background: card.color }}>
            {initials}
          </div>
          <h1 className="mt-3 text-xl font-semibold tracking-tight text-fg">{card.name}</h1>
          <p className="text-sm text-muted">
            {card.role} · {card.company}
          </p>

          <div className="mt-5 grid grid-cols-4 gap-2">
            {actions.map((a) => (
              <a
                key={a.label}
                href={a.href}
                target={a.href.startsWith("http") ? "_blank" : undefined}
                rel={a.href.startsWith("http") ? "noreferrer" : undefined}
                className="flex flex-col items-center gap-1.5 rounded-xl border border-white/[0.08] bg-white/[0.03] py-2.5 text-[10px] text-muted transition-colors hover:border-white/20 hover:text-fg"
              >
                <a.icon className="h-4 w-4" />
                {a.label}
              </a>
            ))}
          </div>

          <div className="mt-5 space-y-2 border-t border-white/[0.06] pt-4 text-sm">
            <a href={`mailto:${card.email}`} className="flex items-center gap-2 text-muted hover:text-fg">
              <Mail className="h-4 w-4 text-faint" /> {card.email}
            </a>
            <a href={`tel:${card.phone}`} className="flex items-center gap-2 text-muted hover:text-fg">
              <Phone className="h-4 w-4 text-faint" /> {card.phone}
            </a>
          </div>

          <div className="mt-5">
            <SaveContact
              name={card.name}
              role={card.role}
              company={card.company}
              email={card.email}
              phone={card.phone}
              website={card.website}
            />
          </div>
        </div>
      </main>

      <Link
        href="/"
        className="mt-6 inline-flex items-center gap-2 rounded-full border border-white/10 px-4 py-1.5 text-xs text-faint transition-colors hover:text-fg"
      >
        Made with Brandloomia
        <span className="h-1.5 w-1.5 rounded-full bg-brand-2" />
      </Link>
    </div>
  );
}
