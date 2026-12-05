import { describe, expect, it } from "vitest";
import { edgeKey, layoutMap } from "./mapLayout";

describe("concept map layout", () => {
  it("puts the hub on top and its concepts on the level below, without overlaps", () => {
    const ids = ["a", "b", "c", "d", "e", "f"];
    const edges = [{ from: "b", to: "a" }, { from: "b", to: "c" }, { from: "b", to: "d" }, { from: "c", to: "d" }, { from: "d", to: "e" }];
    const l = layoutMap(ids, edges);
    expect(l.pos.b.y).toBe(0);
    expect(l.pos.a.y).toBeGreaterThan(0);
    expect(l.pos.e.y).toBeGreaterThan(l.pos.d.y);
    // c–d is a cross link: not part of the tree
    expect(l.tree.has(edgeKey("c", "d"))).toBe(false);
    expect(l.tree.has(edgeKey("b", "c"))).toBe(true);
    // the loose one sits below everything
    expect(l.pos.f.y).toBeGreaterThan(l.pos.e.y);
    const pts = ids.map((id) => l.pos[id]);
    for (let i = 0; i < pts.length; i++) for (let j = i + 1; j < pts.length; j++) expect(Math.hypot(pts[i].x - pts[j].x, pts[i].y - pts[j].y)).toBeGreaterThan(40);
  });
  it("wraps a hub with many concepts into rows", () => {
    const ids = ["h", ...Array.from({ length: 16 }, (_, i) => `k${i}`)];
    const l = layoutMap(ids, ids.slice(1).map((k) => ({ from: "h", to: k })));
    const ys = new Set(ids.slice(1).map((k) => l.pos[k].y));
    expect(ys.size).toBeGreaterThan(1);
  });
});
