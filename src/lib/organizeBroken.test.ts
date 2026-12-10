import { describe, expect, it } from "vitest";
import { parseOrganizeResponse } from "./organize";
import { parseNoteBlocks } from "./text";

describe("AI answers cut short", () => {
  it("takes the note out of a JSON answer that was cut off", () => {
    const raw = '{"content": "# FXML\\n\\nEl controlador separa la intención.\\n\\n## Estructura\\n- Uno\\n- Do';
    const r = parseOrganizeResponse(raw);
    expect(r.content.split("\n")[0]).toBe("# FXML");
    expect(r.content).toContain("## Estructura");
  });
  it("fixes a note that came back on one line with \\\\n written out", () => {
    const r = parseOrganizeResponse(JSON.stringify({ content: "# T\\n\\nTexto uno\\n## Dos", tags: [] }));
    expect(r.content).toBe("# T\n\nTexto uno\n## Dos");
  });
  it("reads an already broken saved note with its line breaks", () => {
    const saved = '{"content": "# FXML\\n\\nTexto\\n\\n## Parte';
    const blocks = parseNoteBlocks(saved);
    expect(blocks[0]).toMatchObject({ type: "heading", level: 1 });
    expect(blocks.length).toBeGreaterThan(2);
  });
});

describe("the note from DI UD6 T1", () => {
  it("splits title and body even with one real line break among written-out ones", () => {
    const saved = "# DI UD6 T1: Qué es un informe\nUn informe es información.\\n\\n## Gancho\\n\\nEsto mándamelo en papel\\n\\n## Tensión\\n\\n- Uno\\n- Dos";
    const blocks = parseNoteBlocks(saved);
    expect(blocks[0]).toMatchObject({ type: "heading", level: 1 });
    expect(blocks.filter((b) => b.type === "heading").length).toBe(3);
  });
  it("leaves code with a printed \\\\n alone", () => {
    const note = "# T\nTexto\n<c\nprintf(\"hola\\n\");\n>";
    expect(parseNoteBlocks(note).map((b) => b.type)).toEqual(["heading", "paragraph", "codeBlock"]);
  });
});

describe("written-out breaks inside some lines", () => {
  it("splits them into real lines, outside code", () => {
    const saved = "## Dilema\n- Uno\n\n**Pros y contras ampliados**\\n- **Informe con filtros:** única fuente.\\n- **Informes separados:** cada lector.\n<c\nprintf(\"a\\n\");\n>";
    const blocks = parseNoteBlocks(saved);
    expect(blocks.map((b) => b.type)).toEqual(["heading", "bulletList", "paragraph", "bulletList", "codeBlock"]);
    expect((blocks[4] as { code: string }).code).toContain("\\n");
  });
});
