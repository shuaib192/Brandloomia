// Building blocks shared by every section type. docs/architecture/SITE-BUILDER.md
import { z } from 'zod';

const SAFE_PROTOCOLS = new Set(['https:', 'mailto:', 'tel:']);

/** An external link a tenant typed in: https, mailto or tel only (no javascript:, data:, http:). */
export const SafeUrl = z
  .string()
  .trim()
  .max(2000)
  .refine((value) => {
    try {
      return SAFE_PROTOCOLS.has(new URL(value).protocol);
    } catch {
      return false;
    }
  }, 'Use an https://, mailto: or tel: link');

/**
 * Where a button or menu item points. Internal links store ids, so they survive slug changes
 * (SITE-BUILDER.md#links-inside-sections).
 */
export const Link = z
  .discriminatedUnion('kind', [
    z.object({ kind: z.literal('page'), pageId: z.uuid() }),
    z.object({ kind: z.literal('product'), productId: z.uuid() }),
    z.object({ kind: z.literal('url'), url: SafeUrl, newTab: z.boolean().default(false) }),
  ])
  .meta({ id: 'Link' });
export type Link = z.infer<typeof Link>;

/** A MediaAsset id plus alt text (WCAG: required on content images). Never a raw URL. */
export const ImageRef = z
  .object({ mediaId: z.uuid(), alt: z.string().trim().min(1).max(200) })
  .meta({ id: 'ImageRef' });
export type ImageRef = z.infer<typeof ImageRef>;

export const Button = z.object({ label: z.string().trim().min(1).max(40), href: Link }).meta({ id: 'Button' });
export type Button = z.infer<typeof Button>;

export const Heading = z.string().trim().max(120);
export const ShortText = z.string().trim().max(500);

// ─── Rich text (Tiptap JSON, allow-listed) ──────────────────────────────────
// Stored as Tiptap JSON and rendered server-side through this allow-list. Never raw HTML.
// Unknown node types are rejected; unknown attributes are stripped.

const Mark = z.discriminatedUnion('type', [
  z.object({ type: z.literal('bold') }),
  z.object({ type: z.literal('italic') }),
  z.object({ type: z.literal('underline') }),
  z.object({ type: z.literal('link'), attrs: z.object({ href: SafeUrl }) }),
]);

const Inline = z.discriminatedUnion('type', [
  z.object({ type: z.literal('text'), text: z.string().min(1).max(10_000), marks: z.array(Mark).max(4).optional() }),
  z.object({ type: z.literal('hardBreak') }),
]);
const Inlines = z.array(Inline).max(500).optional();

const Paragraph = z.object({ type: z.literal('paragraph'), content: Inlines });
const HeadingNode = z.object({
  type: z.literal('heading'),
  attrs: z.object({ level: z.union([z.literal(2), z.literal(3), z.literal(4)]) }),
  content: Inlines,
});
const Blockquote = z.object({ type: z.literal('blockquote'), content: z.array(Paragraph).min(1).max(20) });

export interface ListNode {
  type: 'bulletList' | 'orderedList';
  content: { type: 'listItem'; content: (z.infer<typeof Paragraph> | ListNode)[] }[];
}
const List: z.ZodType<ListNode> = z.lazy(() =>
  z.object({
    type: z.enum(['bulletList', 'orderedList']),
    content: z
      .array(z.object({ type: z.literal('listItem'), content: z.array(z.union([Paragraph, List])).min(1).max(10) }))
      .min(1)
      .max(100),
  }),
);

const Block = z.union([Paragraph, HeadingNode, Blockquote, List]);

const MAX_RICH_TEXT_CHARS = 50_000;
export const RichText = z
  .object({ type: z.literal('doc'), content: z.array(Block).max(200) })
  .refine((doc) => JSON.stringify(doc).length <= MAX_RICH_TEXT_CHARS, 'This text is too long')
  .meta({ id: 'RichText', description: 'Tiptap JSON with an allow-list of nodes and marks.' });
export type RichText = z.infer<typeof RichText>;

/** A one-paragraph RichText document, for defaults. */
export function richText(...paragraphs: string[]): RichText {
  return { type: 'doc', content: paragraphs.map((text) => ({ type: 'paragraph', content: [{ type: 'text', text }] })) };
}
