import { describe, expect, it } from "vitest";
import { boardSvg, cleanShapes, paintOf, shapeSvg } from "./whiteboard";

describe("whiteboard", () => {
  it("keeps valid shapes, clamps points, drops junk", () => {
    const s = cleanShapes([{ t: "line", c: 1, a: [-5, 10], b: [5000, 20] }, { t: "nope" }, { t: "text", c: 9, a: [1, 1], s: "  " }, "x"]);
    expect(s).toEqual([{ t: "line", c: 1, a: [-5, 10], b: [3600, 20] }]);
  });
  it("escapes text in the SVG", () => {
    const svg = boardSvg(cleanShapes([{ t: "text", c: 0, a: [10, 10], s: '<script>"' }]));
    expect(svg).not.toContain("<script>");
    expect(svg).toContain("&lt;script&gt;&quot;");
  });
  it("on screen the default ink follows --board-ink so it shows in dark mode", () => {
    const [ink, red] = cleanShapes([{ t: "text", c: 0, a: [10, 10], s: "a" }, { t: "text", c: 1, a: [10, 30], s: "b" }]);
    expect(shapeSvg(ink, [], true)).toContain("var(--board-ink, #37352f)");
    expect(shapeSvg(red, [], true)).toContain("#e16259");
    expect(paintOf("#37352F")).toContain("--board-ink");
  });
  it("printed and exported pictures keep the plain colour", () => {
    const svg = boardSvg(cleanShapes([{ t: "text", c: 0, a: [10, 10], s: "a" }]));
    expect(svg).toContain('fill="#37352f"');
    expect(svg).not.toContain("var(");
  });
});
