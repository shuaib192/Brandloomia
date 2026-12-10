// Images as published (SITE-BUILDER.md#draft-vs-live): URLs are resolved at publish time so
// the live site doesn't change when the library is edited, and the media cleanup job keeps
// files that something live still uses.
import type { Prisma } from '@brandloomia/db';
import { MediaVariant, type LiveMediaMap } from '@brandloomia/shared';
import { AppError } from './errors.js';
import type { ObjectStorage } from './storage.js';

export type MediaProblem = { mediaId: string; message: string };

export async function resolveLiveMedia(
  tx: Prisma.TransactionClient,
  storage: ObjectStorage | null,
  ids: Iterable<string>,
): Promise<{ media: LiveMediaMap; problems: MediaProblem[] }> {
  const wanted = [...new Set(ids)];
  const media: LiveMediaMap = {};
  const problems: MediaProblem[] = [];
  if (wanted.length === 0) return { media, problems };
  if (!storage) throw new AppError('SERVICE_UNAVAILABLE', "File storage is not configured, so images can't be published");

  const rows = await tx.mediaAsset.findMany({
    where: { id: { in: wanted }, deletedAt: null },
    select: { id: true, status: true, storageKey: true, alt: true, width: true, height: true, variants: true },
  });
  const byId = new Map(rows.map((r) => [r.id, r]));
  for (const id of wanted) {
    const row = byId.get(id);
    if (!row || row.status === 'failed') {
      problems.push({ mediaId: id, message: 'An image here was deleted or could not be processed' });
    } else if (row.status !== 'ready') {
      problems.push({ mediaId: id, message: 'An image here is still processing; try again in a moment' });
    } else {
      media[id] = {
        id,
        alt: row.alt,
        url: storage.publicUrl(row.storageKey),
        width: row.width,
        height: row.height,
        variants: MediaVariant.array()
          .catch([])
          .parse(row.variants ?? [])
          .map((v) => ({ width: v.width, url: storage.publicUrl(v.key) })),
      };
    }
  }
  return { media, problems };
}
