export * from './generated/prisma/client.js';
export { createPrismaClient, disconnectPrisma, getPrisma } from './client.js';
export { PLATFORM_TABLES_WITH_TENANT_ID } from './platform-tables.js';
export { forTenant, TENANT_MODELS, withTenantTransaction, type TenantDb } from './tenant-client.js';
export { TENANT_MODEL_NAMES, type TenantModelName } from './generated/tenant-models.js';
