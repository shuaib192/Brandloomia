const data = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "Organization",
      name: "Brandloomia",
      url: "https://brandloomia.com",
      description:
        "AI website builder for African businesses.",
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
