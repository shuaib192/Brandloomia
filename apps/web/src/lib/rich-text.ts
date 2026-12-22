import type { RichText } from "@brandloomia/shared";

/** Plain-text editing of the rich text the API stores: one line becomes one paragraph. */
export function textToRichText(text: string): RichText {
  return {
    type: "doc",
    content: text
      .split("\n")
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line) => ({ type: "paragraph", content: [{ type: "text", text: line }] })),
  };
}

export function richTextToText(doc: unknown): string {
  function walk(node: unknown): string {
    if (typeof node !== "object" || node === null) return "";
    const { type, text, content } = node as { type?: string; text?: string; content?: unknown[] };
    if (type === "text") return text ?? "";
    if (type === "hardBreak") return "\n";
    const inner = (content ?? []).map(walk).join("");
    return ["paragraph", "heading", "listItem"].includes(type ?? "") ? `${inner}\n` : inner;
  }
  return walk(doc).trim();
}
