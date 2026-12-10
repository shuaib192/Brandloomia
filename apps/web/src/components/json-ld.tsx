const data = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "Organization",
      name: "Brandloomia",
      url: "https://brandloomia.com",
      description:
        "Multi-tenant website builder for African businesses: websites, shops, bookings, courses and digital cards.",
    },
    {
      "@type": "WebSite",
      name: "Brandloomia",
      url: "https://brandloomia.com",
    },
  ],
};

export function JsonLd() {
  const json = JSON.stringify(data).replace(/</g, "\\u003c");
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: json }} />;
}
