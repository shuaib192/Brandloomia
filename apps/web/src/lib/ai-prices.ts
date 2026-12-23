// Prices are read by code, not the model: it kept filing them as questions instead of services.
export interface Price {
  name: string;
  price: string;
}

const PRICE = /^(.*?)(?:\s*[:=–-]\s*|\s+(?:is|are|at|for|to|now|costs?)\s+|\s+)(₦|\$|£|€|n(?=\d)|ngn\s?)?(\d[\d,]*(?:\.\d+)?)(k)?\s*(?:naira|ngn)?\s*((?:per|each|a)(?:\s+[a-z]+)?)?$/i;
const LEAD = /^(?:(?:please|pls|abeg|and|so|now|ok(?:ay)?|yes|show|add|put|set|change|update|make|use|our|my|the|a|an|these|this|prices?|costs?|of|for|are|is|to|on|site|website|services?|section|with)\b[\s:,-]*)+/i;
const NOT_A_PRODUCT = /\b(?:call|phone|whatsapp|number|budget|years?|since|open|close|discount|off|above|below|over|under|from|between|customers?|people|section|page|size|px|if|when|not|and|or|we|i|you|they|sell|have|get|pay|remove|delete|hide|take|prices?|costs?|only)\b/i;

const MONEY = /₦|\$|£|€|\bnaira\b|\bngn\b|\bn\d/i;

/** Every item with its price, or null when any part of the message is something else. */
export function readPrices(message: string, asked: boolean): Price[] | null {
  if (!asked && !MONEY.test(message) && !/\b(?:prices?|costs?)\b/i.test(message)) return null;
  const parts = message
    .replace(/[.!?]+\s*$/, "")
    // A comma inside 5,000 is part of the number.
    .split(/[;\n]|,(?!\d{3}(?!\d))|\s+and\s+/i)
    .map((part) => part.trim())
    .filter(Boolean);
  const found: Price[] = [];
  for (const part of parts) {
    const match = PRICE.exec(part);
    if (!match) return null;
    const [, before = "", sign, digits = "", thousand, unit] = match;
    const name = before.replace(LEAD, "").replace(/\b(?:prices?|costs?)$/i, "").trim();
    const amount = Number(digits.replaceAll(",", "")) * (thousand ? 1000 : 1);
    // 0801… is a phone number, and a long "name" is a sentence.
    if (!/^[\p{L}][\p{L}\p{N}\s'&()/+-]*$/u.test(name) || name.split(/\s+/).length > 5 || NOT_A_PRODUCT.test(name)) return null;
    if (digits.startsWith("0") || !(amount > 0) || amount > 99_999_999) return null;
    const symbol = sign && /[$£€]/.test(sign) ? sign : "₦";
    found.push({ name: name.charAt(0).toUpperCase() + name.slice(1), price: `${symbol}${amount.toLocaleString("en-NG")}${unit ? ` ${unit.toLowerCase()}` : ""}` });
  }
  return found.length > 0 ? found : null;
}

/** "₦5,000 · Fresh every morning": the price goes first and replaces an older one. */
export function withPrice(price: string, description: string): string {
  const words = description.replace(/^(?:[₦$£€]\s?\d[\d,.]*k?|\d[\d,.]*k?\s*(?:naira|ngn))(?: (?:per|each|a)(?: [a-z]+)?)?(?: · |$)/i, "");
  return words ? `${price} · ${words}` : price;
}
