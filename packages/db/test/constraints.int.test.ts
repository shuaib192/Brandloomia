// Database constraints Prisma can't express (migration 20261209190000_full_data_model).
// They are the last line of defence behind service checks: BOOK-2, PAYMENTS.md rules 2–3.
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { disconnectPrismaAdmin, getPrismaAdmin } from '../src/admin.js';
import { disconnectPrisma } from '../src/client.js';
import { withTenantTransaction } from '../src/tenant-client.js';
import { createTenantFixture, type TenantFixture } from '../src/testing.js';

let T: TenantFixture;

beforeAll(async () => {
  T = await createTenantFixture(getPrismaAdmin(), { slug: 'tenant-constraints' });
});

afterAll(async () => {
  await disconnectPrisma();
  await disconnectPrismaAdmin();
});

function booking(checkIn: string, checkOut: string, status: 'pending' | 'cancelled' = 'pending') {
  return withTenantTransaction(T.id, (tx) =>
    tx.booking.create({
      data: {
        tenantId: T.id,
        reference: `BL-BKG-${randomUUID()}`,
        roomTypeId: T.ids.RoomType,
        roomId: T.ids.Room,
        guestName: 'Guest',
        guestEmail: 'guest@example.com',
        checkIn: new Date(checkIn),
        checkOut: new Date(checkOut),
        status,
        currency: 'NGN',
        nightlyMinor: 1000,
        totalMinor: 1000,
      },
    }),
  );
}

describe('Booking overlap (BOOK-2)', () => {
  // The fixture already holds room 101 for [2026-03-01, 2026-03-03).
  it('rejects an overlapping booking for the same room', async () => {
    await expect(booking('2026-03-02', '2026-03-04')).rejects.toThrow();
  });

  it('allows checking in on the day another guest checks out', async () => {
    await expect(booking('2026-03-03', '2026-03-05')).resolves.toBeDefined();
  });

  it('ignores cancelled bookings', async () => {
    await expect(booking('2026-03-01', '2026-03-02', 'cancelled')).resolves.toBeDefined();
  });

  it('rejects checkOut on or before checkIn', async () => {
    await expect(booking('2026-04-02', '2026-04-02')).rejects.toThrow();
  });
});

describe('Stock and money checks', () => {
  it('rejects negative product stock', async () => {
    await expect(
      withTenantTransaction(T.id, (tx) =>
        tx.product.update({ where: { id: T.ids.Product }, data: { stock: { decrement: 1000 } } }),
      ),
    ).rejects.toThrow();
  });

  it('rejects a review with no target or two targets', async () => {
    const base = { tenantId: T.id, authorName: 'A', rating: 5 };
    await expect(withTenantTransaction(T.id, (tx) => tx.review.create({ data: base }))).rejects.toThrow();
    await expect(
      withTenantTransaction(T.id, (tx) =>
        tx.review.create({ data: { ...base, productId: T.ids.Product, courseId: T.ids.Course } }),
      ),
    ).rejects.toThrow();
  });

  it('rejects a rating outside 1–5', async () => {
    await expect(
      withTenantTransaction(T.id, (tx) =>
        tx.review.create({ data: { tenantId: T.id, productId: T.ids.Product, authorName: 'A', rating: 6 } }),
      ),
    ).rejects.toThrow();
  });

  it('rejects a payment linked to two things, but allows an unmatched one', async () => {
    const base = {
      tenantId: T.id,
      channel: 'bank_transfer' as const,
      status: 'success' as const,
      amountMinor: 100,
      tenantAmountMinor: 100,
      currency: 'NGN',
    };
    await expect(
      withTenantTransaction(T.id, (tx) =>
        tx.payment.create({
          data: { ...base, providerRef: randomUUID(), orderId: T.ids.Order, donationId: T.ids.Donation },
        }),
      ),
    ).rejects.toThrow();
    await expect(
      withTenantTransaction(T.id, (tx) => tx.payment.create({ data: { ...base, providerRef: randomUUID() } })),
    ).resolves.toBeDefined();
  });

  it('rejects a duplicate (provider, providerRef) payment', async () => {
    const existing = await getPrismaAdmin().payment.findUniqueOrThrow({ where: { id: T.ids.Payment } });
    await expect(
      withTenantTransaction(T.id, (tx) =>
        tx.payment.create({
          data: {
            tenantId: T.id,
            providerRef: existing.providerRef,
            channel: 'card',
            status: 'success',
            amountMinor: 1,
            tenantAmountMinor: 1,
            currency: 'NGN',
          },
        }),
      ),
    ).rejects.toThrow();
  });
});
