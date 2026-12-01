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
