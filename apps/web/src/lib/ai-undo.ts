// Server only. Undo for the AI builder: compare the draft before and after a turn and list the
// API calls that would put it back. The browser runs them as the signed-in user.
export interface UndoStep {
  method: "PATCH" | "PUT" | "DELETE";
  path: string;
  body?: unknown;
}

type Get = <T>(path: string) => Promise<T>;
type Row = { id: string } & Record<string, unknown>;

const RECORDS = ["/services", "/faqs", "/testimonials", "/team-members", "/posts"];

interface Draft {
  site: Record<string, unknown>;
  pages: (Row & { sections: Row[] })[];
  records: Row[][];
  menus: { key: string; items: MenuItem[] }[];
}
interface MenuItem {
  label: string;
  link: unknown;
  children?: MenuItem[];
}

export async function readDraft(get: Get): Promise<Draft> {
  const list = (path: string) => get<{ items: Row[] }>(`${path}?limit=50`).then((r) => r.items, () => []);
  // One read at a time, to go easy on the API's database connections.
  const site = await get<Record<string, unknown>>("/site");
  const pages = await list("/pages");
  const menus = await get<{ items: Draft["menus"] }>("/menus").then((r) => r.items, () => []);
  const records: Row[][] = [];
  for (const path of RECORDS) records.push(await list(path));
  const detailed: Draft["pages"] = [];
  for (const page of pages.slice(0, 12)) detailed.push(await get<Row & { sections: Row[] }>(`/pages/${page.id}`));
  return { site, pages: detailed, menus, records };
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const plain = (items: MenuItem[]): MenuItem[] =>
  items.map(({ label, link, children }) => ({ label, link, ...(children ? { children: plain(children) } : {}) }));

export function undoSteps(before: Draft, after: Draft): UndoStep[] {
  const steps: UndoStep[] = [];

  const site = Object.fromEntries(
    ["templateKey", "theme", "settings"].filter((key) => !same(before.site[key], after.site[key])).map((key) => [key, before.site[key]]),
  );
  if (Object.keys(site).length > 0) steps.push({ method: "PATCH", path: "/site", body: site });

  for (const page of after.pages) {
    const old = before.pages.find((item) => item.id === page.id);
    if (!old) {
      steps.push({ method: "DELETE", path: `/pages/${page.id}` });
      continue;
    }
    if (old.title !== page.title) steps.push({ method: "PATCH", path: `/pages/${page.id}`, body: { title: old.title } });
    for (const section of page.sections) {
      const was = old.sections.find((item) => item.id === section.id);
      if (!was) steps.push({ method: "DELETE", path: `/sections/${section.id}` });
      else if (!same(was.data, section.data) || was.visible !== section.visible) {
        steps.push({ method: "PATCH", path: `/sections/${section.id}`, body: { data: was.data, visible: was.visible } });
      }
    }
    const order = old.sections.map((item) => item.id).filter((id) => page.sections.some((item) => item.id === id));
    const now = page.sections.map((item) => item.id).filter((id) => order.includes(id));
    // Runs after the new sections are deleted, so the list is complete again.
    if (!same(order, now)) steps.push({ method: "PUT", path: `/pages/${page.id}/sections/order`, body: { ids: order } });
  }

  RECORDS.forEach((path, index) => {
    for (const record of after.records[index] ?? []) {
      const was = before.records[index]?.find((item) => item.id === record.id);
      if (!was) steps.push({ method: "DELETE", path: `${path}/${record.id}` });
      else {
        const body = Object.fromEntries(
          ["name", "summary", "question", "answer", "isPublished"].filter((key) => key in was && !same(was[key], record[key])).map((key) => [key, was[key]]),
        );
        if (Object.keys(body).length > 0) steps.push({ method: "PATCH", path: `${path}/${record.id}`, body });
      }
    }
  });

  for (const menu of after.menus) {
    const was = before.menus.find((item) => item.key === menu.key);
    if (was && !same(plain(was.items), plain(menu.items))) steps.push({ method: "PUT", path: `/menus/${menu.key}`, body: { items: plain(was.items) } });
  }

  return steps;
}
