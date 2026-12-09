// Slugs tenants can never claim (docs/architecture/MULTI-TENANCY.md#reserved-slugs).
// Platform hosts, infrastructure words, and brand-impersonation risks. Add offensive words as needed.
export const RESERVED_SLUGS: ReadonlySet<string> = new Set([
  // platform & infrastructure
  'www', 'app', 'admin', 'api', 'api-hooks', 'mail', 'smtp', 'imap', 'pop', 'ftp', 'ns1', 'ns2',
  'status', 'docs', 'help', 'support', 'blog', 'cdn', 'static', 'assets', 'media', 'img', 'images',
  'dashboard', 'billing', 'login', 'logout', 'signup', 'register', 'auth', 'account', 'accounts',
  'customers', 'staging', 'dev', 'test', 'demo', 'internal', 'webhooks', 'hooks', 'security',
  'legal', 'terms', 'privacy', 'about', 'contact', 'pricing', 'careers', 'jobs', 'news', 'root',
  'system', 'null', 'undefined',
  // our brand
  'brandloomia', 'brand-loomia', 'loomia',
  // impersonation-prone brands (payments, identity, big platforms)
  'paystack', 'flutterwave', 'stripe', 'paypal', 'google', 'apple', 'microsoft', 'facebook',
  'meta', 'instagram', 'whatsapp', 'amazon', 'netflix', 'bank', 'gtbank', 'zenith', 'firstbank',
  'access', 'opay', 'palmpay', 'moniepoint', 'kuda',
]);
