// SITE-4: the curated theme fonts, self-hosted by next/font. Not preloaded: a site uses two.
import { DM_Sans, Inter, Lato, Lora, Merriweather, Montserrat, Open_Sans, Playfair_Display, Poppins } from "next/font/google";
import type { SiteTheme } from "@brandloomia/shared";

const inter = Inter({ subsets: ["latin"], preload: false });
const dmSans = DM_Sans({ subsets: ["latin"], preload: false });
const poppins = Poppins({ subsets: ["latin"], weight: ["400", "500", "600", "700"], preload: false });
const montserrat = Montserrat({ subsets: ["latin"], preload: false });
const openSans = Open_Sans({ subsets: ["latin"], preload: false });
const lato = Lato({ subsets: ["latin"], weight: ["400", "700"], preload: false });
const playfair = Playfair_Display({ subsets: ["latin"], preload: false });
const lora = Lora({ subsets: ["latin"], preload: false });
const merriweather = Merriweather({ subsets: ["latin"], preload: false });

export const themeFonts: Record<SiteTheme["headingFont"], string> = {
  Inter: inter.style.fontFamily,
  "DM Sans": dmSans.style.fontFamily,
  Poppins: poppins.style.fontFamily,
  Montserrat: montserrat.style.fontFamily,
  "Open Sans": openSans.style.fontFamily,
  Lato: lato.style.fontFamily,
  "Playfair Display": playfair.style.fontFamily,
  Lora: lora.style.fontFamily,
  Merriweather: merriweather.style.fontFamily,
};
