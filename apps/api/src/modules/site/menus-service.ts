// Navigation menus (SITE-6): a header and a footer menu, one level of nesting. Saved whole:
// the editor sends the full tree and it replaces the old one in one transaction.
import { withTenantTransaction, type Prisma } from '@brandloomia/db';
import { Link, MENU_KEYS, type MenuKey, type MenuResponse, type UpdateMenuInput } from '@brandloomia/shared';
import type { ServiceContext } from '../../lib/context.js';
import { assertReferences, json, lockList, siteId } from './helpers.js';

const MENU_NAMES: Record<MenuKey, string> = { header: 'Header', footer: 'Footer' };

interface ItemRow {
  id: string;
  parentId: string | null;
  label: string;
  link: unknown;
}

export function toTree(items: ItemRow[]): MenuResponse['items'] {
  const leaf = (i: ItemRow) => ({ id: i.id, label: i.label, link: Link.parse(i.link) });
  return items
    .filter((i) => i.parentId === null)
    .map((top) => ({ ...leaf(top), children: items.filter((c) => c.parentId === top.id).map(leaf) }));
}

export const ITEM_QUERY = {
  orderBy: [{ position: 'asc' as const }, { id: 'asc' as const }],
  select: { id: true, parentId: true, label: true, link: true },
} satisfies Prisma.MenuItemFindManyArgs;

/** Both menus, empty if never saved. */
export async function listMenus(ctx: ServiceContext): Promise<MenuResponse[]> {
  const menus = await ctx.db.menu.findMany({ select: { key: true, name: true, items: ITEM_QUERY } });
  return MENU_KEYS.map((key) => {
    const menu = menus.find((m) => m.key === key);
    return { key, name: menu?.name ?? MENU_NAMES[key], items: menu ? toTree(menu.items) : [] };
  });
}

export async function updateMenu(ctx: ServiceContext, key: MenuKey, input: UpdateMenuInput): Promise<MenuResponse> {
  return withTenantTransaction(ctx.tenant.id, async (tx) => {
    const site = await siteId(tx);
    await lockList(tx, `menu:${site}:${key}`);
    await assertReferences(tx, input.items, 'items');

    const menu = await tx.menu.upsert({
      where: { tenantId_siteId_key: { tenantId: ctx.tenant.id, siteId: site, key } },
      update: {},
      create: { tenantId: ctx.tenant.id, siteId: site, key, name: MENU_NAMES[key] },
      select: { id: true, name: true },
    });
    await tx.menuItem.deleteMany({ where: { menuId: menu.id } });
    for (const [position, item] of input.items.entries()) {
      const parent = await tx.menuItem.create({
        data: { tenantId: ctx.tenant.id, menuId: menu.id, label: item.label, link: json(item.link), position },
        select: { id: true },
      });
      if (item.children.length > 0) {
        await tx.menuItem.createMany({
          data: item.children.map((c, i) => ({
            tenantId: ctx.tenant.id,
            menuId: menu.id,
            parentId: parent.id,
            label: c.label,
            link: json(c.link),
            position: i,
          })),
        });
      }
    }
    const items = await tx.menuItem.findMany({ where: { menuId: menu.id }, ...ITEM_QUERY });
    return { key, name: menu.name, items: toTree(items) };
  });
}
