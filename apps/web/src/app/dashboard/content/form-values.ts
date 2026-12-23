import { richTextToText, textToRichText } from "@/lib/rich-text";
import type { Field } from "./collections";

export type Item = { id: string } & Record<string, unknown>;
export type Values = Record<string, string | boolean>;

function read(item: Item, name: string): unknown {
  const [head, tail] = name.split(".");
  const value = item[head];
  if (!tail) return value;
  return typeof value === "object" && value !== null ? (value as Record<string, unknown>)[tail] : undefined;
}

export function toValues(fields: Field[], item: Item | null): Values {
  const values: Values = {};
  for (const field of fields) {
    const value = item ? read(item, field.name) : undefined;
    if (field.kind === "toggle") values[field.name] = typeof value === "boolean" ? value : field.name === "isPublished";
    else if (field.kind === "rich") values[field.name] = richTextToText(value);
    // Integer maths only: money never goes through a float.
    else if (field.kind === "price")
      values[field.name] = typeof value === "number" ? `${Math.trunc(value / 100)}.${String(value % 100).padStart(2, "0")}` : "";
    else values[field.name] = value === null || value === undefined ? "" : String(value);
  }
  return values;
}

function toMinor(text: string): number | null {
  const match = /^(\d{1,12})(?:\.(\d{1,2}))?$/.exec(text.replaceAll(",", "").trim());
  if (!match) return null;
  return Number(match[1]) * 100 + Number((match[2] ?? "").padEnd(2, "0"));
}

export function validate(fields: Field[], values: Values): string | null {
  for (const field of fields) {
    const value = values[field.name];
    if (typeof value !== "string") continue;
    if (field.required && !value.trim()) return `${field.label} is required.`;
    if (field.kind === "price" && value.trim() && toMinor(value) === null) return "Enter the price as a number, like 2500 or 2500.50.";
  }
  return null;
}

export function toBody(fields: Field[], values: Values, item: Item | null): Record<string, unknown> {
  const body: Record<string, unknown> = {};
  const before = toValues(fields, item);
  const nested: Record<string, Record<string, string>> = {};
  for (const field of fields) {
    const value = values[field.name];
    if (field.name.includes(".")) {
      const [head, tail] = field.name.split(".");
      nested[head] ??= { ...((item?.[head] as Record<string, string> | undefined) ?? {}) };
      if (typeof value === "string" && value.trim()) nested[head][tail] = value.trim();
      else delete nested[head][tail];
    } else if (typeof value === "boolean") {
      body[field.name] = value;
    } else if (field.kind === "rich") {
      // Untouched text isn't resent, so formatting made elsewhere survives.
      if (item && value === before[field.name]) continue;
      body[field.name] = value.trim() || field.required ? textToRichText(value) : null;
    } else if (field.kind === "price") {
      const minor = toMinor(value ?? "");
      body[field.name] = minor;
      body.currency = minor === null ? null : "NGN";
    } else if (field.kind === "rating") {
      body[field.name] = value ? Number(value) : null;
    } else {
      body[field.name] = value?.trim() || null;
    }
  }
  return { ...body, ...nested };
}
