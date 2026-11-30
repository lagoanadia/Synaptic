import { describe, expect, it } from "vitest";
import { blocksOf, kindsFor, plainLines, preview, recognisedAs, reformat } from "./imageText";

const LIST = "1. Lo que entra es un record\n2. @Valid: si una regla falla\n3. created(...) pone el 201";
const MIXED = "## Flujo de datos\n\nEl cliente envía una petición.\n\n- GET /api/reservas\n- POST /api/reservas\n\n| Código | Significado |\n|---|---|\n| 200 | OK |\n| 404 | No existe |";

describe("imageText", () => {
  it("says what it recognised", () => {
    expect(recognisedAs(LIST)).toEqual(["Lista numerada"]);
    expect(recognisedAs(MIXED)).toEqual(["Título", "Texto", "Lista", "Tabla"]);
  });
  it("reads blocks: headings, lists, tables (no separator row), code", () => {
    const b = blocksOf(MIXED + "\n<java\nint a = 1;\n>");
    expect(b.map((x) => x.t)).toEqual(["h", "text", "bullet", "table", "code"]);
    expect(b[3]).toEqual({ t: "table", rows: [["Código", "Significado"], ["200", "OK"], ["404", "No existe"]] });
    expect(b[4]).toEqual({ t: "code", lines: ["int a = 1;"] });
  });
  it("auto keeps the text as it is", () => {
    expect(reformat(LIST, "auto")).toBe(LIST);
  });
  it("as text: every piece a paragraph, no markers", () => {
    expect(reformat(LIST, "text")).toBe("Lo que entra es un record\n\n@Valid: si una regla falla\n\ncreated(...) pone el 201");
  });
  it("as a list: numbered when it was numbered, bulleted otherwise", () => {
    expect(reformat(LIST, "list")).toBe("1. Lo que entra es un record\n2. @Valid: si una regla falla\n3. created(...) pone el 201");
    expect(reformat("Uno\nDos", "list")).toBe("- Uno\n- Dos");
  });
  it("as a title: one heading", () => {
    expect(reformat("Flujo\nde datos", "title")).toBe("## Flujo de datos");
  });
  it("as a table: its own, or the columns it finds, or nothing", () => {
    expect(reformat(MIXED, "table")).toBe(MIXED);
    expect(reformat("GET: lee\nPOST: crea", "table")).toBe("| GET | lee |\n| POST | crea |");
    expect(reformat("una frase suelta\notra frase sin columnas", "table")).toBeNull();
    expect(kindsFor("una frase suelta\notra frase")).toEqual(["auto", "text", "title", "list"]);
    expect(kindsFor("GET: lee\nPOST: crea")).toContain("table");
  });
  it("previews the first lines without markers", () => {
    expect(preview(LIST, 2)).toBe("Lo que entra es un record · @Valid: si una regla falla");
    expect(plainLines("| a | b |\n|---|---|")).toEqual(["a · b"]);
  });
});
