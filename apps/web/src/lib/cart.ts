export interface CartLine {
  id: string;
  qty: number;
}

const keyFor = (slug: string) => `bl-cart:${slug}`;

export function loadCart(slug: string): CartLine[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(keyFor(slug));
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (x): x is CartLine =>
        typeof x === "object" &&
        x !== null &&
        typeof (x as CartLine).id === "string" &&
        typeof (x as CartLine).qty === "number" &&
        (x as CartLine).qty > 0,
    );
  } catch {
    return [];
  }
}

export function saveCart(slug: string, lines: CartLine[]) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(keyFor(slug), JSON.stringify(lines));
  } catch {
    /* ignore quota / privacy errors */
  }
}
