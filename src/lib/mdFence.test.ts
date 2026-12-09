import { describe, expect, it } from "vitest";
import { parseNoteBlocks } from "./text";

describe("Markdown leftovers from the AI", () => {
  it("reads ``` fences as a code block", () => {
    const b = parseNoteBlocks("Antes\n```java\npublic class A {\n    @FXML private TextField n;\n}\n    ```\n- `@FXML`: anotación");
    expect(b.map((x) => x.type)).toEqual(["paragraph", "codeBlock", "bulletList"]);
    const code = b[1] as { code: string; language: string };
    expect(code.language).toBe("java");
    expect(code.code).toBe("public class A {\n    @FXML private TextField n;\n}");
  });
  it("turns **`x`** into code, without stray backticks", () => {
    const b = parseNoteBlocks("- **`@FXML`**: anotación");
    const item = (b[0] as { items: { inline: { type: string; value?: string }[] }[] }).items[0].inline;
    expect(item[0]).toEqual({ type: "code", value: "@FXML" });
  });
});
