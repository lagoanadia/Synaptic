import { describe, expect, it } from "vitest";
import { docToText, textToDoc } from "./richText";

describe("dividing line", () => {
  it("survives saving and opening again", () => {
    const doc = { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Arriba" }] }, { type: "horizontalRule" }, { type: "paragraph", content: [{ type: "text", text: "Abajo" }] }] };
    const text = docToText(doc);
    expect(text).toContain("---");
    const back = textToDoc(text);
    expect(back.content?.map((n) => n.type)).toEqual(["paragraph", "horizontalRule", "paragraph"]);
  });
});

describe("table column widths", () => {
  it("survive saving and opening again", () => {
    const cell = (type: string, text: string, w?: number) => ({ type, ...(w ? { attrs: { colwidth: [w] } } : {}), content: [{ type: "paragraph", content: [{ type: "text", text }] }] });
    const doc = { type: "doc", content: [{ type: "table", content: [{ type: "tableRow", content: [cell("tableHeader", "A", 120), cell("tableHeader", "B")] }, { type: "tableRow", content: [cell("tableCell", "1", 120), cell("tableCell", "2")] }] }] };
    const text = docToText(doc);
    expect(text.split("\n")[0]).toBe("|~120|~|");
    const back = textToDoc(text);
    const first = back.content?.[0]?.content?.[0]?.content ?? [];
    expect(first.map((c) => c.attrs?.colwidth ?? null)).toEqual([[120], null]);
    expect(back.content?.[0]?.content).toHaveLength(2);
  });
});
