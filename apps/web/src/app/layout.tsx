import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono, Instrument_Serif } from "next/font/google";
import { Toaster } from "@/components/toast";
import { JsonLd } from "@/components/json-ld";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

const instrumentSerif = Instrument_Serif({
  variable: "--font-instrument-serif",
  subsets: ["latin"],
  weight: "400",
  style: ["normal", "italic"],
});

export const metadata: Metadata = {
  metadataBase: new URL("https://brandloomia.com"),
  applicationName: "Brandloomia",
  authors: [{ name: "Brandloomia" }],
  creator: "Brandloomia",
  publisher: "Brandloomia",
  title: {
    default: "Brandloomia — Beautiful websites that run your business",
    template: "%s · Brandloomia",
  },
  description:
    "Launch a stunning website, online shop, bookings, courses and digital business cards — on your own domain, live in minutes. No code required.",
  keywords: [
    "website builder",
    "online store",
    "small business website",
    "bookings",
    "courses",
    "digital vCard",
    "Nigeria",
  ],
  openGraph: {
    type: "website",
    siteName: "Brandloomia",
    title: "Brandloomia — Beautiful websites that run your business",
    description:
      "A website, shop, bookings, courses and more — live in minutes on your own domain. No code required.",
  },
  twitter: {
    card: "summary_large_image",
    title: "Brandloomia — Beautiful websites that run your business",
    description:
      "A website, shop, bookings, courses and more — live in minutes on your own domain.",
  },
};

export const viewport: Viewport = {
  themeColor: "#0c0907",
  colorScheme: "dark",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} ${instrumentSerif.variable} h-full scroll-smooth`}
    >
      <body className="min-h-full bg-bg text-fg antialiased">
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[200] focus:rounded-lg focus:bg-surface focus:px-4 focus:py-2 focus:text-sm focus:text-fg focus:outline focus:outline-2 focus:outline-brand"
        >
          Skip to content
        </a>
        {children}
        <JsonLd />
        <Toaster />
      </body>
    </html>
  );
}
