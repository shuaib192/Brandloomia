import type { CSSProperties, ReactNode } from "react";
import Link from "next/link";
import type { LiveSnapshot } from "@brandloomia/shared";
import { themeFonts } from "./fonts";
import { hrefFor, Picture } from "./parts";

/** Black or white, whichever reads better on the colour. */
function readableOn(hex: string): string {
  const [r = 0, g = 0, b = 0] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.179 ? "#0a0a0a" : "#ffffff";
}

export function SiteShell({ site, brand, showBranding, children }: { site: LiveSnapshot; brand: string; showBranding: boolean; children: ReactNode }) {
  const { theme, settings } = site;
  const style = {
    "--p": theme.primaryColor,
    "--on-p": readableOn(theme.primaryColor),
    "--s": theme.secondaryColor,
    "--on-s": readableOn(theme.secondaryColor),
    "--heading": themeFonts[theme.headingFont],
    fontFamily: themeFonts[theme.bodyFont],
    colorScheme: "light",
  } as CSSProperties;
  const menu = (key: "header" | "footer") => {
    const saved = site.menus.find((item) => item.key === key)?.items ?? [];
    const links = saved.flatMap((item) => [item, ...item.children]).map((item) => ({ label: item.label, href: hrefFor(item.link, site) }));
    return links.length > 0 ? links : site.pages.map((page) => ({ label: page.title, href: `/${page.slug}` }));
  };
  const links = (items: ReturnType<typeof menu>, className: string) =>
    items.map((item, index) => (item.href ? <a key={index} href={item.href} className={className}>{item.label}</a> : null));
  const logo = theme.logo && site.media[theme.logo.mediaId];
  const mark = logo ? <Picture id={theme.logo?.mediaId} alt={brand} site={site} eager className="h-9 w-auto" /> : <span className="text-lg font-bold tracking-tight [font-family:var(--heading)]">{brand}</span>;
  const socials = Object.entries(settings.socials).filter((entry): entry is [string, string] => Boolean(entry[1]));

  return (
    <div style={style} data-template={site.templateKey} className="flex min-h-svh flex-col bg-white text-neutral-900 antialiased data-[template=creative]:bg-[#faf7f2]">
      <header className="sticky top-0 z-40 border-b border-neutral-200/70 bg-white/85 backdrop-blur-xl in-data-[template=creative]:border-transparent in-data-[template=creative]:bg-[#faf7f2]/90 in-data-[template=storefront]:border-b-4 in-data-[template=storefront]:border-(--p)">
        <div className="mx-auto flex h-[72px] max-w-6xl items-center justify-between gap-6 px-5 sm:px-8">
          <Link href="/" aria-label={`${brand} home`}>{mark}</Link>
          <nav aria-label="Main" className="hidden items-center gap-8 md:flex">
            {links(menu("header"), "text-[15px] font-medium text-neutral-600 transition hover:text-neutral-950")}
          </nav>
          <details className="md:hidden">
            <summary className="grid h-11 w-11 cursor-pointer list-none place-items-center rounded-full border border-neutral-200" aria-label="Menu">☰</summary>
            <nav aria-label="Mobile" className="absolute inset-x-0 top-[72px] flex flex-col border-b border-neutral-200 bg-white px-5 py-3 shadow-xl">
              {links(menu("header"), "py-3 text-lg font-medium")}
            </nav>
          </details>
        </div>
      </header>
      <main id="main-content" className="flex-1">{children}</main>
      <footer className="bg-neutral-950 text-neutral-400">
        <div className="mx-auto grid max-w-6xl gap-10 px-5 py-16 sm:grid-cols-3 sm:px-8">
          <div>
            <p className="text-xl font-bold text-white [font-family:var(--heading)]">{brand}</p>
            {settings.contact.address ? <p className="mt-3">{settings.contact.address}</p> : null}
            {settings.contact.email ? <a className="mt-1 block hover:text-white" href={`mailto:${settings.contact.email}`}>{settings.contact.email}</a> : null}
          </div>
          <nav aria-label="Footer" className="flex flex-col gap-2">{links(menu("footer"), "hover:text-white")}</nav>
          <div className="flex flex-col gap-2 capitalize">
            {socials.map(([name, url]) => <a key={name} href={url} rel="noopener noreferrer" target="_blank" className="hover:text-white">{name}</a>)}
          </div>
        </div>
        <p className="border-t border-white/10 px-5 py-6 text-center text-sm">
          © {brand}{showBranding ? <> · <a href="https://brandloomia.com" className="hover:text-white">Made with Brandloomia</a></> : null}
        </p>
      </footer>
    </div>
  );
}
