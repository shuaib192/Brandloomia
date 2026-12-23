export type InfoSection = { h: string; body?: string; bullets?: string[] };

export type InfoPageContent = {
  eyebrow: string;
  title: string;
  intro: string;
  updated?: string;
  stats?: { value: string; label: string }[];
  sections: InfoSection[];
  contactChannels?: { label: string; email: string; note: string }[];
  showContactForm?: boolean;
  faq?: { q: string; a: string }[];
  services?: { name: string; uptime: string; bars: number[] }[];
  cta?: { title: string; body: string; label: string; href: string };
};

const days = (seed: number) =>
  Array.from({ length: 30 }, (_, i) => (((i * 7 + seed) % 11 === 0) ? 0.55 : 1));

export const INFO_PAGES: Record<string, InfoPageContent> = {
  about: {
    eyebrow: "About us",
    title: "Beautiful websites for every business.",
    intro:
      "Brandloomia is the fastest way for African businesses to look world-class online — websites, shops, bookings and courses, live in minutes.",
    stats: [
      { value: "12,000+", label: "businesses launched" },
      { value: "38", label: "countries" },
      { value: "99.99%", label: "platform uptime" },
      { value: "< 5 min", label: "from signup to live" },
    ],
    sections: [
      {
        h: "Our story",
        body: "Most small businesses can't afford a designer, a developer and a hosting bill. We watched brilliant founders lose customers to a link that looked unfinished — so we collapsed the whole stack into one beautiful tool.",
        bullets: [
          "Founded in Lagos with a small, product-obsessed team.",
          "Built for real constraints: phones, slow connections and local payments.",
          "Every template is hand-crafted, never a generic block-it-yourself page.",
        ],
      },
      {
        h: "Our mission",
        body: "Make it possible for any founder to launch something they are genuinely proud to share — without hiring anyone — in the time it takes to make coffee.",
      },
      {
        h: "What we build",
        bullets: [
          "A website builder with hand-crafted, conversion-ready templates.",
          "An online store with Paystack, Flutterwave and Stripe built in.",
          "Bookings, reservations and course delivery out of the box.",
          "A shareable digital business card for your link in bio.",
          "Analytics that tell you what's actually working.",
        ],
      },
      {
        h: "How we work",
        bullets: [
          "Craft first — we sweat spacing, motion and typography.",
          "Ship small, learn fast, and never break what's live.",
          "Africa-first, but built to a world standard.",
          "Honest pricing with no lock-in and no hidden cut of your sales.",
        ],
      },
      {
        h: "Where we're going",
        body: "We're starting with Nigerian businesses and building for the continent. Next up: multi-currency checkout, richer automation and a marketplace of professionally designed templates.",
      },
    ],
    cta: {
      title: "Launch something you're proud of.",
      body: "Start free — no card required. Build your site, connect your domain and share it today.",
      label: "Start free",
      href: "/signup",
    },
  },

  contact: {
    eyebrow: "Contact",
    title: "Talk to us.",
    intro:
      "Whether you're launching your first site or moving a growing business over, we're a message away.",
    contactChannels: [
      { label: "Support", email: "hello@brandloomia.com", note: "Replies within a few hours on weekdays." },
      { label: "Sales & migrations", email: "sales@brandloomia.com", note: "Moving a catalog? We'll map it out with you." },
      { label: "Press & partnerships", email: "press@brandloomia.com", note: "Interviews, assets and collaborations." },
      { label: "Security", email: "security@brandloomia.com", note: "Responsible disclosure — we respond fast." },
    ],
    sections: [
      { h: "Response times", body: "Support is monitored Monday to Friday, 9am–6pm WAT, with a first reply usually within a few hours. Urgent outages are handled around the clock." },
      { h: "Where we are", body: "We're a remote-first team headquartered in Lagos, Nigeria, building for businesses across Africa and beyond." },
      { h: "For developers", body: "Building an integration? Email developers@brandloomia.com and we'll send API access details and sandbox keys." },
    ],
    showContactForm: true,
  },

  blog: {
    eyebrow: "Blog",
    title: "Stories, tips and product news.",
    intro: "Guides to help you sell more, look sharper and grow a business people love.",
    sections: [
      {
        h: "Playbooks",
        body: "Practical, no-fluff guides for founders — from pricing your first product to turning followers into repeat customers.",
        bullets: [
          "How to price your first product in a tough market.",
          "Turning Instagram followers into paying customers.",
          "The five pictures every product page needs.",
          "Getting your first 100 orders without ads.",
        ],
      },
      { h: "Product updates", body: "What we shipped, what changed and why — written in plain language, not changelog robot." },
      { h: "Customer stories", body: "Real businesses, real numbers. How founders went from a link in their bio to a store that pays the rent." },
    ],
    cta: {
      title: "New posts, in your inbox.",
      body: "We're publishing practical playbooks every week. Create an account and we'll keep you posted.",
      label: "Create your site",
      href: "/signup",
    },
  },

  careers: {
    eyebrow: "Careers",
    title: "Build with us.",
    intro: "We're a small, product-obsessed team making the web feel possible for everyone.",
    sections: [
      {
        h: "How we work",
        bullets: [
          "Remote-first across time zones, async by default.",
          "Small team, big ownership — you ship and see your work live.",
          "Craft over process. We care deeply about the details.",
        ],
      },
      {
        h: "Open roles",
        body: "We don't have public openings right now, but we're always happy to meet thoughtful people. Send work you're proud of and we'll keep you in mind.",
        bullets: [
          "Frontend engineer — Next.js, React, TypeScript.",
          "Product designer — systems thinking, beautiful interfaces.",
          "Growth — content, community and local payments.",
        ],
      },
      {
        h: "Perks",
        bullets: [
          "Competitive pay and real equity for early teammates.",
          "Remote setup, learning budget and generous leave.",
          "A team that ships fast and supports each other.",
        ],
      },
      {
        h: "Hiring process",
        bullets: [
          "A short intro call to understand your goals.",
          "A paid, scoped exercise — no free work marathon.",
          "A conversation with the team, then an offer.",
        ],
      },
    ],
    cta: {
      title: "Send us work you're proud of.",
      body: "No cover letter templates. A link and a few sentences about why this problem matters to you is plenty.",
      label: "Email jobs@brandloomia.com",
      href: "mailto:jobs@brandloomia.com",
    },
  },

  help: {
    eyebrow: "Help center",
    title: "How can we help?",
    intro: "Answers to the things people ask us most. Still stuck? We're one email away.",
    sections: [
      {
        h: "Getting started",
        body: "Most people go live in under five minutes.",
        bullets: [
          "Create your account and pick a template.",
          "Replace the text and images with your own.",
          "Connect a domain (or use your free subdomain).",
          "Hit publish — we handle the SSL certificate.",
        ],
      },
      {
        h: "Domains & SSL",
        bullets: [
          "Use a domain you already own or register one through us.",
          "We verify DNS automatically and issue SSL for free.",
          "Changes usually go live within minutes, not days.",
        ],
      },
      {
        h: "Payments",
        bullets: [
          "Connect Paystack, Flutterwave or Stripe in a few clicks.",
          "Money goes straight to your account — we never take a cut of sales.",
          "Payouts follow your provider's normal schedule.",
        ],
      },
      {
        h: "Billing & plans",
        bullets: [
          "Paid plans renew automatically until cancelled.",
          "Cancel anytime and keep access until the period ends.",
          "Need an invoice or a plan change? Contact support.",
        ],
      },
    ],
    faq: [
      { q: "Do I need a credit card to start?", a: "No. You can build and preview your site on the free plan. Add a card only when you're ready to connect a custom domain or unlock paid features." },
      { q: "Can I use my own domain?", a: "Yes. Point your domain's DNS to Brandloomia (or transfer it in) and we'll issue an SSL certificate automatically." },
      { q: "Can I move my existing store?", a: "We help with migrations from popular platforms. Email sales@brandloomia.com with your store link and we'll map out the move." },
      { q: "Do you take a percentage of my sales?", a: "Never on your product sales. Your payment provider's standard fees apply, and that's it." },
      { q: "Is there a mobile app?", a: "The entire dashboard is built mobile-first and works beautifully in any phone browser — no download required." },
      { q: "Can I cancel anytime?", a: "Yes. Cancel from Settings → Billing. You keep access until the end of your current period, and your content stays exportable." },
    ],
    cta: {
      title: "Still need a hand?",
      body: "Our support team is one message away, and we usually reply within a few hours on weekdays.",
      label: "Contact support",
      href: "/contact",
    },
  },

  docs: {
    eyebrow: "Developers",
    title: "Developer documentation.",
    intro: "Build on Brandloomia with our API, webhooks and integrations.",
    sections: [
      {
        h: "REST API",
        body: "Our REST API is documented with OpenAPI and served from the API app in development at /docs. Every endpoint is generated from typed schemas, so it never drifts from the code.",
        bullets: [
          "OpenAPI 3.1 spec with interactive reference.",
          "Typed request/response schemas via Zod.",
          "Session-based auth for the dashboard, token access for integrations.",
          "Versioned endpoints with clear deprecation policy.",
        ],
      },
      {
        h: "Webhooks",
        bullets: [
          "Subscribe to events like order.paid and site.published.",
          "Every request is signed so you can verify authenticity.",
          "Automatic retries with exponential backoff on failure.",
        ],
      },
      {
        h: "SDKs & examples",
        body: "First-party examples for JavaScript/TypeScript are on the way. In the meantime, any HTTP client works — the spec is the source of truth.",
      },
      {
        h: "Rate limits",
        body: "Limits are generous and returned in response headers. Need higher throughput? Ask us about a production key.",
      },
    ],
    cta: {
      title: "Want early API access?",
      body: "API access is rolling out to Business and Pro plans. Tell us what you're building and we'll get you set up.",
      label: "Email developers@brandloomia.com",
      href: "mailto:developers@brandloomia.com",
    },
  },

  status: {
    eyebrow: "System status",
    title: "All systems operational.",
    intro: "Live health of the Brandloomia platform, updated continuously.",
    services: [
      { name: "Website builder", uptime: "99.99%", bars: days(1) },
      { name: "Dashboards", uptime: "99.98%", bars: days(3) },
      { name: "Checkout & orders", uptime: "99.99%", bars: days(5) },
      { name: "Payments", uptime: "99.97%", bars: days(7) },
      { name: "API", uptime: "99.99%", bars: days(9) },
      { name: "Email delivery", uptime: "99.96%", bars: days(11) },
    ],
    sections: [
      { h: "Uptime target", body: "We target 99.99% uptime and run redundant checks against every service from multiple regions. When something degrades, status updates are posted here first." },
      {
        h: "Recent incidents",
        body: "No incidents in the last 30 days. Here's our recent history:",
        bullets: [
          "No incidents currently open.",
          "Last incident: resolved within 12 minutes, fully documented.",
          "Post-incident reviews are published after major events.",
        ],
      },
      { h: "How we monitor", body: "Synthetic checks run every 30 seconds against the API, checkout and dashboards, with alerting to on-call engineers." },
    ],
    cta: {
      title: "Want status updates by email?",
      body: "Subscribe and we'll notify you the moment something changes — nothing more.",
      label: "Subscribe to updates",
      href: "mailto:status@brandloomia.com",
    },
  },

  community: {
    eyebrow: "Community",
    title: "Join the community.",
    intro: "Learn from other founders, share what's working and get early access to new features.",
    sections: [
      { h: "Community forum", body: "Ask questions, swap templates and celebrate launches with thousands of Brandloomia builders." },
      { h: "WhatsApp group", body: "Get quick answers and product updates. Ask us for an invite when you create your account." },
      { h: "Events", body: "We host regular online sessions on selling online, pricing and design. Members get first access." },
      { h: "Showcase", body: "Launched something you love? Share it with the community and get featured on our homepage." },
    ],
    cta: {
      title: "Come build with us.",
      body: "Create your free account and we'll send you an invite to the community.",
      label: "Join the community",
      href: "mailto:community@brandloomia.com",
    },
  },

  privacy: {
    eyebrow: "Legal",
    title: "Privacy Policy.",
    intro: "We collect as little as possible, protect it carefully, and never sell your data.",
    updated: "23 December 2026",
    sections: [
      { h: "Overview", body: "This policy explains what we collect, why we collect it and the choices you have. It applies whenever you use Brandloomia's websites, dashboard and services." },
      {
        h: "Information we collect",
        bullets: [
          "Account details such as your name, email and password (stored hashed).",
          "The content you create — pages, products, images and orders.",
          "Basic usage analytics needed to run and improve the service.",
          "Payment details are handled by our payment partners, not stored by us.",
        ],
      },
      {
        h: "How we use your information",
        bullets: [
          "To provide the product and keep it secure.",
          "To support you and send essential service emails.",
          "To detect abuse, fraud and outages.",
          "To improve features using aggregated, de-identified data.",
        ],
      },
      { h: "AI builder", body: "When you use the AI builder, we send your messages and parts of your website, such as its text, colours, contact details and picture file names, to Groq, the company that runs the AI model. We don't send your password or payment details. Please don't type private information into the chat. If you don't use the AI builder, nothing is sent to Groq." },
      { h: "Cookies & analytics", body: "We use a small number of cookies to keep you logged in and remember preferences. Aggregate analytics help us understand what to improve — never to track you across other websites." },
      {
        h: "How we share information",
        bullets: [
          "With payment processors to complete your transactions.",
          "With hosting and infrastructure providers under strict contracts.",
          "With authorities only where legally required.",
          "We never sell personal data or use it to train third-party models.",
        ],
      },
      { h: "Data retention", body: "We keep your data while your account is active and for a limited period afterwards to meet legal and accounting obligations. You can request deletion at any time." },
      { h: "Security", body: "Data is encrypted in transit, passwords are hashed with Argon2id, and access is restricted and logged. No system is perfect, but we treat security as a first-class feature." },
      {
        h: "Your rights",
        bullets: [
          "Access, correct or export your data.",
          "Delete your account and content.",
          "Object to certain processing or withdraw consent.",
          "Lodge a complaint with your local data authority.",
        ],
      },
      { h: "International transfers", body: "We may process data in countries other than yours. Where we do, we rely on appropriate safeguards to protect it." },
      { h: "Children", body: "Brandloomia is not intended for children under 16, and we don't knowingly collect their data." },
      { h: "Changes", body: "If we make material changes we'll notify you by email or in-product before they take effect." },
      { h: "Contact", body: "Questions about privacy? Email privacy@brandloomia.com and we'll respond promptly." },
    ],
    cta: {
      title: "Your data, your control.",
      body: "You can export or delete your data at any time from Settings, or by emailing our privacy team.",
      label: "Email privacy@brandloomia.com",
      href: "mailto:privacy@brandloomia.com",
    },
  },

  terms: {
    eyebrow: "Legal",
    title: "Terms of Service.",
    intro: "The agreement between you and Brandloomia when you use our products.",
    updated: "9 December 2026",
    sections: [
      { h: "Agreement", body: "By creating an account or using Brandloomia, you agree to these terms. If you don't agree, please don't use the service." },
      { h: "Eligibility", body: "You must be at least 16 and able to enter a binding contract. If you use Brandloomia for a business, you confirm you're authorised to act for it." },
      { h: "Your account", body: "You're responsible for your content and for keeping your login secure. Notify us immediately if you suspect unauthorised access." },
      {
        h: "Acceptable use",
        bullets: [
          "Don't break the law or infringe others' rights.",
          "Don't publish malware, phishing or deceptive content.",
          "Don't abuse, overload or attempt to disrupt the platform.",
          "Don't resell the service without written permission.",
        ],
      },
      {
        h: "Plans & billing",
        bullets: [
          "Paid plans renew automatically until cancelled.",
          "You can cancel any time and keep access until the period ends.",
          "Fees are exclusive of applicable taxes unless stated otherwise.",
          "Sales made through your store are settled by your payment provider.",
        ],
      },
      { h: "Your content & intellectual property", body: "You own the content you create. You grant us the limited licence needed to host and display it. We own the Brandloomia platform, brand and templates." },
      { h: "Third-party services", body: "Features may rely on third parties such as payment providers. Their terms apply to their services, and we're not responsible for their acts." },
      { h: "Disclaimers", body: "The service is provided \u201cas is\u201d without warranties of any kind, to the extent permitted by law. We don't guarantee uninterrupted or error-free operation." },
      { h: "Limitation of liability", body: "To the extent permitted by law, Brandloomia is not liable for indirect or consequential losses, and our total liability is limited to the amount you paid in the prior 12 months." },
      { h: "Termination", body: "You can close your account whenever you like. We may suspend accounts that abuse the platform or violate these terms, with notice where practical." },
      { h: "Governing law", body: "These terms are governed by the laws of the Federal Republic of Nigeria, without regard to conflict-of-law rules." },
      { h: "Changes", body: "We may update these terms. Material changes will be communicated before they take effect; continued use means acceptance." },
      { h: "Contact", body: "Questions about these terms? Email legal@brandloomia.com." },
    ],
    cta: {
      title: "Questions about the terms?",
      body: "Our team is happy to walk you through anything that isn't clear.",
      label: "Email legal@brandloomia.com",
      href: "mailto:legal@brandloomia.com",
    },
  },

  cookies: {
    eyebrow: "Legal",
    title: "Cookie Policy.",
    intro: "How and why we use cookies, in plain language.",
    updated: "9 December 2026",
    sections: [
      { h: "What are cookies", body: "Small files stored by your browser that help a website remember you between visits." },
      {
        h: "Cookies we use",
        bullets: [
          "Essential: keep you securely logged in (e.g. our session cookie).",
          "Preferences: remember your theme and language choices.",
          "Analytics: understand aggregate usage so we can improve.",
        ],
      },
      {
        h: "Third-party cookies",
        bullets: [
          "Payment providers may set cookies during checkout.",
          "Analytics tools set cookies to measure aggregate traffic.",
          "We don't use cookies to track you across other websites.",
        ],
      },
      { h: "Managing cookies", body: "You can clear or block cookies in your browser settings. Some parts of the product, like staying logged in, need them to work." },
      { h: "Changes", body: "If we change how we use cookies, we'll update this page and, where appropriate, notify you." },
      { h: "Contact", body: "Questions about cookies? Email privacy@brandloomia.com." },
    ],
    cta: {
      title: "Want to know more?",
      body: "Our privacy policy explains the full picture, in equally plain language.",
      label: "Read the Privacy Policy",
      href: "/privacy",
    },
  },
};
