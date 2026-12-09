import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'prisma/config';

// Prisma 7 doesn't load .env itself. Load the repo-root .env if present
// (CI and production pass real environment variables instead).
const rootEnv = fileURLToPath(new URL('../../.env', import.meta.url));
if (existsSync(rootEnv)) process.loadEnvFile(rootEnv);

// Prisma Studio connects as the admin (BYPASSRLS) role so you can browse every tenant's data.
export default defineConfig({
  schema: 'prisma/schema.prisma',
  datasource: {
    url: process.env.DATABASE_ADMIN_URL ?? '',
  },
});
