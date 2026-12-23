// Server only. A whole-site build. The model only writes the words and picks colours; the pages
// are assembled here, so no page or old item can be forgotten.
type Json = Record<string, unknown>;

// Deliberately narrow: "make my website look nicer" must never replace the pages.
export const FULL_BUILD = /\b(build|rebuild|redo)\b.{0,30}\b(web ?site|site)\b|\b(create|make|design)\b( me)? (a|an)( new)? (web ?site)\b|\b(start (over|afresh|again)|from scratch)\b/i;

export const CONTENT_PROMPT = `You write the words for a small business website. Use ONLY facts the user gave: never invent prices, hours, addresses, phone numbers, delivery promises, years or reviews. Write warm, specific, simple English.
Answer with one JSON object:
{"name":"business name","heading":"short banner headline","subheading":"one sentence","button":"2-3 words","about":"two or three sentences","servicesHeading":"...","services":[{"title":"...","description":"one sentence"}],"ctaHeading":"...","contactIntro":"one sentence","faqs":[{"question":"...","answer":"..."}],"primaryColor":"#RRGGBB","secondaryColor":"#RRGGBB","phone":"","whatsapp":"","address":""}
Give 3 services (related things they clearly offer) and up to 3 faqs answerable from the user's facts. Leave phone, whatsapp and address empty unless given.`;

const isJson = (value: unknown): value is Json => typeof value === "object" && value !== null && !Array.isArray(value);
const list = (value: unknown) => (Array.isArray(value) ? value.filter(isJson) : []);
const str = (value: unknown, fallback = "") => (typeof value === "string" && value.trim() ? value.trim() : fallback);
const hex = (value: unknown) => (/^#[0-9a-f]{6}$/i.test(str(value)) ? str(value) : undefined);

interface Targets {
  businessName: string;
  pages: { alias: string; slug: string }[];
  oldItems: string[];
}

/** Turns the model's words into the same steps the chat uses. */
export function siteActions(content: Json, { businessName, pages, oldItems }: Targets): { name: string; actions: Json[] } {
  const name = str(content.name, businessName);
  const find = (slug: string) => pages.find((page) => page.slug === slug)?.alias;
  const [home, about, contact] = [find("") ?? pages[0]?.alias, find("about"), find("contact")];
  const services = list(content.services).slice(0, 6).filter((item) => str(item.title));
  const faqs = list(content.faqs).slice(0, 4).filter((item) => str(item.question) && str(item.answer));
  const link = contact ? { kind: "page", pageId: contact } : undefined;
  const contactSection = { sectionType: "contact", data: { heading: `Contact ${name}`, intro: str(content.contactIntro, "Get in touch with us.") } };
  const aboutSection = { sectionType: "about", data: { heading: `About ${name}`, body: str(content.about, `Welcome to ${name}.`) } };

  const sections: Json[] = [
    {
      sectionType: "hero",
      data: {
        heading: str(content.heading, name),
        subheading: str(content.subheading),
        ...(link ? { button: { label: str(content.button, "Contact us"), href: link } } : {}),
      },
    },
    aboutSection,
    ...(services.length
      ? [{ sectionType: "services", data: { heading: str(content.servicesHeading, "What we offer"), source: "inline", items: services.map((item) => ({ title: str(item.title), description: str(item.description) })) } }]
      : []),
    { sectionType: "cta", data: { heading: str(content.ctaHeading, "Ready to order?") } },
    contactSection,
    ...(faqs.length ? [{ sectionType: "faq", data: { heading: "Questions" } }] : []),
  ];

  const details = Object.fromEntries(["phone", "whatsapp", "address"].filter((key) => str(content[key])).map((key) => [key, str(content[key])]));
  const primaryColor = hex(content.primaryColor);
  const secondaryColor = hex(content.secondaryColor);

  return {
    name,
    actions: [
      { type: "set_name", name },
      { type: "set_template", template: "storefront" },
      ...(primaryColor ? [{ type: "set_theme", primaryColor, ...(secondaryColor ? { secondaryColor } : {}) }] : []),
      ...(Object.keys(details).length ? [{ type: "set_contact", ...details }] : []),
      ...(home ? [{ type: "replace_page", pageId: home, sections }] : []),
      // The home page's title is its menu link, and may still be an old business name.
      ...(home ? [{ type: "rename_page", pageId: home, title: "Home" }] : []),
      ...(about && about !== home ? [{ type: "replace_page", pageId: about, sections: [aboutSection] }] : []),
      ...(contact && contact !== home ? [{ type: "replace_page", pageId: contact, sections: [contactSection] }] : []),
      ...oldItems.map((id) => ({ type: "hide_item", id })),
      ...faqs.map((item) => ({ type: "add_faq", question: str(item.question), answer: str(item.answer) })),
    ],
  };
}

/** Replaces a phrase in every piece of text, whatever its capitals. Returns how many it changed. */
export function replaceText(value: unknown, from: string, to: string): { value: unknown; count: number } {
  // Whole words only, so changing "Cake" doesn't turn "Cakes" into "Cakess".
  const pattern = new RegExp(`(?<![\\p{L}\\p{N}])${from.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\p{L}\\p{N}])`, "giu");
  let count = 0;
  const walk = (item: unknown, key: string): unknown => {
    if (Array.isArray(item)) return item.map((child) => walk(child, key));
    if (isJson(item)) return Object.fromEntries(Object.entries(item).map(([name, child]) => [name, walk(child, name)]));
    if (typeof item !== "string" || /^(mediaId|pageId|url|type|kind|variant|source)$/.test(key)) return item;
    return item.replace(pattern, () => (count++, to));
  };
  return { value: walk(value, ""), count };
}
