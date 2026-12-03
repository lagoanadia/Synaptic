import { describe, expect, it } from "vitest";
import { boardSvg, cleanShapes, paintOf, shapeSvg, snapBox, snapResize } from "./whiteboard";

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

describe("text style", () => {
  it("keeps bold, italic and sizes up to 96, drops silly ones", () => {
    const [a, b] = cleanShapes([
      { t: "text", c: 0, a: [1, 1], s: "x", fs: 64, b: true, i: true },
      { t: "text", c: 0, a: [1, 1], s: "y", fs: 400, b: "yes" },
    ]);
    expect(a).toMatchObject({ fs: 64, b: true, i: true });
    expect(b).not.toHaveProperty("fs");
    expect(b).not.toHaveProperty("b");
  });
  it("bold text is drawn bold", () => {
    const [t] = cleanShapes([{ t: "text", c: 0, a: [1, 1], s: "x", b: true, i: true }]);
    expect(shapeSvg(t)).toContain('font-weight="700"');
    expect(shapeSvg(t)).toContain('font-style="italic"');
  });
});

describe("snapBox", () => {
  const other = { x0: 100, y0: 100, x1: 200, y1: 160 };
  it("lines a dragged box up with another one's edge when it's close", () => {
    const r = snapBox({ x0: 97, y0: 300, x1: 170, y1: 340 }, [other], 6);
    expect(r.dx).toBe(3);
    expect(r.dy).toBe(0);
    expect(r.guides.x).toContain(100);
  });
  it("lines up centres too", () => {
    const r = snapBox({ x0: 300, y0: 107, x1: 400, y1: 141 }, [other], 6);
    expect(r.dy).toBe(6);
    expect(r.guides.y).toContain(130);
  });
  it("leaves it alone when nothing is near", () => {
    const r = snapBox({ x0: 400, y0: 400, x1: 450, y1: 450 }, [other], 6);
    expect(r).toEqual({ dx: 0, dy: 0, guides: { x: [], y: [] } });
  });
});

describe("snapResize", () => {
  it("matches a neighbour's width and edge", () => {
    const r = snapResize({ x0: 0, y0: 0, x1: 90, y1: 50 }, [97, 53], [{ x0: 300, y0: 0, x1: 400, y1: 300 }], 8);
    expect(r.to).toEqual([100, 53]);
    const e = snapResize({ x0: 0, y0: 0, x1: 90, y1: 50 }, [295, 60], [{ x0: 300, y0: 0, x1: 400, y1: 300 }], 8);
    expect(e.to[0]).toBe(300);
  });
});
