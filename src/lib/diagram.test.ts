import { describe, expect, it } from "vitest";
import { diagramsToBoards, layoutDiagram, parseDiagram } from "./diagram";

describe("diagrams in notes", () => {
  it("reads boxes and arrows", () => {
    const d = parseDiagram("flow", ["Escribe -> Cambia el estado -> Se redibuja", "Se redibuja -> Escribe"]);
    expect(d?.nodes).toEqual(["Escribe", "Cambia el estado", "Se redibuja"]);
    expect(d?.edges).toEqual([[0, 1], [1, 2], [2, 0]]);
  });
  it("lays out a box per node and an arrow per edge", () => {
    const shapes = layoutDiagram(parseDiagram("tree", ["Raíz -> A", "Raíz -> B", "A -> C"])!);
    expect(shapes.filter((s) => s.t === "rect")).toHaveLength(4);
    expect(shapes.filter((s) => s.t === "line")).toHaveLength(3);
  });
  it("turns blocks into boards and keeps the rest", async () => {
    const out = await diagramsToBoards("Antes\n<<diagram flow\nA -> B\n>>\nDespués\n<<diagram\nsolo una\n>>", async () => "/api/boards/abcdefghijkl");
    expect(out).toBe("Antes\n![image](/api/boards/abcdefghijkl)\nDespués\n- solo una");
  });
});
