// Shipping zones and methods (SHOP-6): flat, free, or free over a subtotal. A zone covers
// countries (empty = everywhere) and optionally states within them (empty = all).
import { withTenantTransaction, type ShippingMethod, type ShippingZone } from '@brandloomia/db';
import type {
  CreateShippingMethodInput,
  CreateShippingZoneInput,
  ShippingMethodResponse,
  ShippingZoneResponse,
  UpdateShippingMethodInput,
  UpdateShippingZoneInput,
} from '@brandloomia/shared';
import type { ServiceContext } from '../../lib/context.js';
import { compact, invalidField, NOT_FOUND, nextPosition, reorder, type Tx } from '../content/helpers.js';
import { lockList } from '../site/helpers.js';

const POSITION = [{ position: 'asc' as const }, { id: 'asc' as const }];
const withMethods = { methods: { orderBy: POSITION } };

export function toMethodResponse(m: ShippingMethod): ShippingMethodResponse {
  return {
    id: m.id,
    zoneId: m.zoneId,
    name: m.name,
    description: m.description,
    rateType: m.rateType,
    priceMinor: m.priceMinor,
    freeOverMinor: m.freeOverMinor,
    currency: m.currency,
    minDays: m.minDays,
    maxDays: m.maxDays,
    isActive: m.isActive,
    position: m.position,
  };
}

function toZoneResponse(z: ShippingZone & { methods: ShippingMethod[] }): ShippingZoneResponse {
  return { id: z.id, name: z.name, countries: z.countries, regions: z.regions, isActive: z.isActive, position: z.position, methods: z.methods.map(toMethodResponse) };
}

/** Does this zone ship to the address? States are compared case-insensitively. */
export function zoneCovers(zone: Pick<ShippingZone, 'countries' | 'regions'>, country: string, state: string | null | undefined): boolean {
  if (zone.countries.length > 0 && !zone.countries.includes(country)) return false;
  if (zone.regions.length === 0) return true;
  const s = state?.trim().toLowerCase();
  return s !== undefined && zone.regions.some((r) => r.toLowerCase() === s);
}

/** What the method costs for this subtotal. */
export function shippingPrice(m: Pick<ShippingMethod, 'rateType' | 'priceMinor' | 'freeOverMinor'>, subtotalMinor: number): number {
  switch (m.rateType) {
    case 'free':
      return 0;
    case 'free_over':
      return m.freeOverMinor !== null && subtotalMinor >= m.freeOverMinor ? 0 : m.priceMinor;
    case 'flat':
      return m.priceMinor;
  }
}

function assertMethod(m: { rateType: string; freeOverMinor: number | null; minDays: number | null; maxDays: number | null }): void {
  if (m.rateType === 'free_over' && m.freeOverMinor === null) throw invalidField('freeOverMinor', 'Set the subtotal above which shipping is free');
  if (m.minDays !== null && m.maxDays !== null && m.minDays > m.maxDays) throw invalidField('maxDays', 'Must be at least minDays');
}

async function loadZone(tx: Tx, id: string) {
  const zone = await tx.shippingZone.findFirst({ where: { id }, include: withMethods });
  if (!zone) throw NOT_FOUND();
  return zone;
}

export async function listZones(ctx: ServiceContext): Promise<ShippingZoneResponse[]> {
  const zones = await ctx.db.shippingZone.findMany({ include: withMethods, orderBy: POSITION });
  return zones.map(toZoneResponse);
}

export async function createZone(ctx: ServiceContext, input: CreateShippingZoneInput): Promise<ShippingZoneResponse> {
  return withTenantTransaction(ctx.tenant.id, async (tx) => {
    await lockList(tx, 'shipping-zones');
    const zone = await tx.shippingZone.create({
      data: { tenantId: ctx.tenant.id, ...input, position: await nextPosition(tx.shippingZone) },
      include: withMethods,
    });
    return toZoneResponse(zone);
  });
}

export async function updateZone(ctx: ServiceContext, id: string, input: UpdateShippingZoneInput): Promise<ShippingZoneResponse> {
  return withTenantTransaction(ctx.tenant.id, async (tx) => {
    await loadZone(tx, id);
    const zone = await tx.shippingZone.update({ where: { id }, data: input, include: withMethods });
    return toZoneResponse(zone);
  });
}

/** Its methods go too; past orders keep the method's name. */
export async function deleteZone(ctx: ServiceContext, id: string): Promise<void> {
  await withTenantTransaction(ctx.tenant.id, async (tx) => {
    await loadZone(tx, id);
    await tx.shippingZone.delete({ where: { id } });
    await compact(tx.shippingZone);
  });
}

export async function reorderZones(ctx: ServiceContext, ids: string[]): Promise<ShippingZoneResponse[]> {
  await withTenantTransaction(ctx.tenant.id, async (tx) => {
    await lockList(tx, 'shipping-zones');
    await reorder(tx.shippingZone, ids);
  });
  return listZones(ctx);
}

export async function createMethod(ctx: ServiceContext, zoneId: string, input: CreateShippingMethodInput): Promise<ShippingZoneResponse> {
  assertMethod(input);
  return withTenantTransaction(ctx.tenant.id, async (tx) => {
    await loadZone(tx, zoneId);
    await tx.shippingMethod.create({
      data: { tenantId: ctx.tenant.id, zoneId, ...input, currency: ctx.tenant.currency, position: await nextPosition(tx.shippingMethod, { zoneId }) },
    });
    return toZoneResponse(await loadZone(tx, zoneId));
  });
}

export async function updateMethod(ctx: ServiceContext, zoneId: string, methodId: string, input: UpdateShippingMethodInput): Promise<ShippingZoneResponse> {
  return withTenantTransaction(ctx.tenant.id, async (tx) => {
    const zone = await loadZone(tx, zoneId);
    const current = zone.methods.find((m) => m.id === methodId);
    if (!current) throw NOT_FOUND();
    assertMethod({ ...current, ...input });
    await tx.shippingMethod.update({ where: { id: methodId }, data: input });
    return toZoneResponse(await loadZone(tx, zoneId));
  });
}

export async function deleteMethod(ctx: ServiceContext, zoneId: string, methodId: string): Promise<ShippingZoneResponse> {
  return withTenantTransaction(ctx.tenant.id, async (tx) => {
    const zone = await loadZone(tx, zoneId);
    if (!zone.methods.some((m) => m.id === methodId)) throw NOT_FOUND();
    await tx.shippingMethod.delete({ where: { id: methodId } });
    await compact(tx.shippingMethod, { zoneId });
    return toZoneResponse(await loadZone(tx, zoneId));
  });
}
