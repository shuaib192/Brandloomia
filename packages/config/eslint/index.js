// Shared ESLint flat config for every Brandloomia workspace package.
// Dependency boundaries come from docs/engineering/MONOREPO.md#dependency-rules.
import js from '@eslint/js';
import { defineConfig } from 'eslint/config';
import tseslint from 'typescript-eslint';

const RULES_DOC = 'docs/engineering/MONOREPO.md#dependency-rules';

/**
 * Internal packages each workspace may import (allow-list). Anything else under
 * @brandloomia/* is rejected. @brandloomia/config is dev tooling and always allowed.
 */
export const ALLOWED_INTERNAL_IMPORTS = {
  shared: [],
  db: ['shared'],
  templates: ['shared', 'ui'],
  ui: ['shared'],
  web: ['shared', 'ui', 'templates', 'email'],
  admin: ['shared', 'ui', 'templates', 'email'],
  api: ['db', 'shared', 'email'],
  worker: ['db', 'shared', 'email'],
};

// prismaAdmin (BYPASSRLS) — docs/architecture/MULTI-TENANCY.md#platform-level-access
const ADMIN_DB_IMPORT = '@brandloomia/db/admin';
// Test code may use it too: isolation tests seed several tenants (TESTING.md).
const ADMIN_DB_ALLOWED_IN_API = ['src/modules/admin/**', 'src/modules/webhooks/**', 'test/**', 'src/**/*.test.ts'];

function boundaryPattern(workspace) {
  const allowed = [...ALLOWED_INTERNAL_IMPORTS[workspace], 'config'];
  return {
    group: [
      '@brandloomia/*',
      ...allowed.flatMap((name) => [`!@brandloomia/${name}`, `!@brandloomia/${name}/*`]),
    ],
    message: `"${workspace}" may only import ${
      ALLOWED_INTERNAL_IMPORTS[workspace].map((n) => `@brandloomia/${n}`).join(', ') || 'no internal packages'
    } (see ${RULES_DOC}).`,
  };
}

const adminDbPattern = {
  group: [ADMIN_DB_IMPORT],
  message:
    'prismaAdmin bypasses RLS. Only the api admin module, the platform webhook handler and the worker may import it (docs/architecture/MULTI-TENANCY.md#platform-level-access).',
};

function restrictedImports(patterns) {
  return { 'no-restricted-imports': ['error', { patterns }] };
}

/**
 * @param {keyof typeof ALLOWED_INTERNAL_IMPORTS} workspace
 */
export function createConfig(workspace) {
  if (!(workspace in ALLOWED_INTERNAL_IMPORTS)) {
    throw new Error(`Unknown workspace "${workspace}" — add it to ALLOWED_INTERNAL_IMPORTS.`);
  }

  const boundaries = [boundaryPattern(workspace)];
  const restrictAdminDb = workspace !== 'worker' && workspace !== 'db';

  return defineConfig(
    { ignores: ['dist/**', '.next/**', '.turbo/**', 'coverage/**', 'src/generated/**', 'next-env.d.ts'] },
    js.configs.recommended,
    tseslint.configs.recommended,
    {
      rules: {
        // CONVENTIONS.md: no `any` — use `unknown` and narrow.
        '@typescript-eslint/no-explicit-any': 'error',
        '@typescript-eslint/consistent-type-imports': 'error',
        // CONVENTIONS.md: use the request logger, not console.log.
        'no-console': 'error',
        // CONVENTIONS.md: no default exports except where a framework needs them.
        'no-restricted-syntax': [
          'error',
          { selector: 'ExportDefaultDeclaration', message: 'Use named exports (docs/engineering/CONVENTIONS.md).' },
        ],
        ...restrictedImports(restrictAdminDb ? [...boundaries, adminDbPattern] : boundaries),
      },
    },
    // Framework/tool config files and Next.js route files need default exports.
    {
      files: ['*.config.{js,mjs,ts}', 'src/app/**/*.{ts,tsx}'],
      rules: { 'no-restricted-syntax': 'off' },
    },
    // In api, prismaAdmin is allowed only in the admin module and the platform webhook handler.
    ...(workspace === 'api'
      ? [{ files: ADMIN_DB_ALLOWED_IN_API, rules: restrictedImports(boundaries) }]
      : []),
  );
}
