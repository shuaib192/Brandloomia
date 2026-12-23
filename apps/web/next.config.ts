import { existsSync } from "node:fs";
import { resolve } from "node:path";
import type { NextConfig } from "next";

// The monorepo keeps one .env at the root (docs/engineering/LOCAL-SETUP.md).
const repoRoot = resolve(process.cwd(), "../..");
const rootEnv = resolve(repoRoot, ".env");
if (existsSync(rootEnv)) {
  const loadEnvFile = (process as NodeJS.Process & { loadEnvFile?: (path: string) => void }).loadEnvFile;
  loadEnvFile?.(rootEnv);
}

const rootDomain = process.env.ROOT_DOMAIN ?? "localhost:3000";
const apiInternalUrl = process.env.API_INTERNAL_URL ?? "http://127.0.0.1:4000";

const nextConfig: NextConfig = {
  // A self-contained server for the Docker image (docs/operations/DEPLOYMENT.md).
  output: "standalone",
  outputFileTracingRoot: repoRoot,
  cacheComponents: true,
  partialPrefetching: true,
  transpilePackages: ["@brandloomia/shared"],
  env: {
    ROOT_DOMAIN: rootDomain,
  },
  async rewrites() {
    // Every browser API call is same-origin. The API recovers the public host from
    // X-Forwarded-Host, which Next sets on external rewrites (see src/proxy.ts).
    return [
      {
        source: "/api/:path*",
        destination: `${apiInternalUrl.replace(/\/$/, "")}/:path*`,
      },
    ];
  },
  turbopack: {
    // The workspace git repo is apps/web only, so Turbopack would otherwise pin its
    // filesystem root there and refuse `next` + `@brandloomia/shared` from the repo root.
    root: repoRoot,
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
