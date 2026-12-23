// Phishing watch (SECURITY.md#abuse): flag tenants whose name or slug contains a bank or brand
// name. The list lives in a platform setting that admins edit; unset = DEFAULT_FLAG_WORDS.
import { getPrisma } from '@brandloomia/db';
import { DEFAULT_FLAG_WORDS, FLAG_WORDS_SETTING, type FlagWords } from '@brandloomia/shared';
import { z } from 'zod';
import { writeAuditLog } from '../../lib/audit.js';
import type { AdminActor } from './service.js';

const Stored = z.object({ words: z.array(z.string()) });

export async function flagWords(): Promise<string[]> {
  const row = await getPrisma().platformSetting.findUnique({ where: { key: FLAG_WORDS_SETTING }, select: { value: true } });
  const parsed = Stored.safeParse(row?.value);
  return parsed.success ? parsed.data.words : [...DEFAULT_FLAG_WORDS];
}

/** The listed words that appear in the name or slug (case-insensitive). */
export function matchFlags(words: readonly string[], name: string, slug: string): string[] {
  const haystack = `${name.toLowerCase()} ${slug}`;
  return words.filter((w) => haystack.includes(w));
}

export async function setFlagWords(actor: AdminActor, input: FlagWords): Promise<{ words: string[] }> {
  await getPrisma().$transaction(async (tx) => {
    await tx.platformSetting.upsert({
      where: { key: FLAG_WORDS_SETTING },
      create: { key: FLAG_WORDS_SETTING, value: { words: input.words }, updatedById: actor.adminId },
      update: { value: { words: input.words }, updatedById: actor.adminId },
    });
    await writeAuditLog(
      {
        action: 'admin.flag_words.updated',
        actorType: 'admin',
        actorId: actor.adminId,
        targetType: 'platform_setting',
        targetId: FLAG_WORDS_SETTING,
        metadata: { count: input.words.length },
        ip: actor.ip,
      },
      tx,
    );
  });
  return { words: input.words };
}
