// A tidy layout for a unit's concept map: each group of connected concepts
// becomes a tree (its best-connected concept on top, the rest in levels
// below, children under their parent so lines don't cross), groups side
// by side, loose concepts in a row underneath. The links the tree doesn't
// use are returned apart, to be drawn faintly. Pure and deterministic.

export type LayoutEdge = { from: string; to: string };
export type MapLayout = { pos: Record<string, { x: number; y: number }>; tree: Set<string>; width: number; height: number };

const GAP_X = 60; // between neighbours on a level
const GAP_Y = 88; // between levels
const GROUP_GAP = 60; // between groups
const MAX_ROW = 7; // a parent's children wrap after this many

export const edgeKey = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`);

export function layoutMap(ids: string[], edges: LayoutEdge[], parentOf: Record<string, string | null | undefined> = {}): MapLayout {
  const adj = new Map<string, string[]>(ids.map((id) => [id, []]));
  for (const e of edges) {
    if (e.from === e.to || !adj.has(e.from) || !adj.has(e.to)) continue;
    if (!adj.get(e.from)!.includes(e.to)) adj.get(e.from)!.push(e.to);
    if (!adj.get(e.to)!.includes(e.from)) adj.get(e.to)!.push(e.from);
  }
  const deg = (id: string) => adj.get(id)!.length;
  const order = new Map(ids.map((id, i) => [id, i]));
  const byRank = (a: string, b: string) => deg(b) - deg(a) || order.get(a)! - order.get(b)!;

  // Connected groups, biggest first.
  const seen = new Set<string>();
  const groups: string[][] = [];
  for (const id of ids) {
    if (seen.has(id)) continue;
    const g: string[] = [];
    const stack = [id];
    seen.add(id);
    while (stack.length) {
      const x = stack.pop()!;
      g.push(x);
      for (const y of adj.get(x)!) if (!seen.has(y)) (seen.add(y), stack.push(y));
    }
    groups.push(g);
  }
  groups.sort((a, b) => b.length - a.length || order.get(a[0])! - order.get(b[0])!);

  const pos: MapLayout["pos"] = {};
  const tree = new Set<string>();
  const loose = groups.filter((g) => g.length === 1).map((g) => g[0]);
  let offsetX = 0;
  let maxY = 0;

  for (const g of groups.filter((x) => x.length > 1)) {
    // Root: a concept with no parent in the group, best connected.
    const inGroup = new Set(g);
    const root = [...g].sort((a, b) => Number(!!(parentOf[a] && inGroup.has(parentOf[a]!))) - Number(!!(parentOf[b] && inGroup.has(parentOf[b]!))) || byRank(a, b))[0];
    // Spanning tree by breadth: each concept hangs from the first one that reaches it.
    const kids = new Map<string, string[]>(g.map((id) => [id, []]));
    const depth = new Map<string, number>([[root, 0]]);
    const queue = [root];
    for (let q = 0; q < queue.length; q++) {
      const x = queue[q];
      for (const y of [...adj.get(x)!].sort(byRank)) {
        if (depth.has(y)) continue;
        depth.set(y, depth.get(x)! + 1);
        kids.get(x)!.push(y);
        tree.add(edgeKey(x, y));
        queue.push(y);
      }
    }
    // Width of each subtree in slots; many children wrap into rows.
    const rows = (x: string) => Math.ceil(kids.get(x)!.length / MAX_ROW);
    const width = new Map<string, number>();
    const measure = (x: string): number => {
      const ks = kids.get(x)!;
      if (!ks.length) return width.set(x, 1).get(x)!;
      let total = 0;
      for (let r = 0; r < rows(x); r++) total = Math.max(total, ks.slice(r * MAX_ROW, (r + 1) * MAX_ROW).reduce((n, k) => n + measure(k), 0));
      return width.set(x, Math.max(1, total)).get(x)!;
    };
    measure(root);
    // Place: a parent centred over its children; wrapped rows go a bit lower.
    let groupMaxX = 0;
    const place = (x: string, left: number, y: number) => {
      const w = width.get(x)!;
      pos[x] = { x: offsetX + (left + w / 2) * GAP_X, y };
      groupMaxX = Math.max(groupMaxX, (left + w) * GAP_X);
      maxY = Math.max(maxY, y);
      const ks = kids.get(x)!;
      for (let r = 0; r < rows(x); r++) {
        const row = ks.slice(r * MAX_ROW, (r + 1) * MAX_ROW);
        const rowW = row.reduce((n, k) => n + width.get(k)!, 0);
        let l = left + (w - rowW) / 2;
        for (const k of row) {
          place(k, l, y + GAP_Y * (1 + r * 0.55));
          l += width.get(k)!;
        }
      }
    };
    place(root, 0, 0);
    offsetX += groupMaxX + GROUP_GAP;
  }

  // Loose concepts: a row underneath (wrapping to the width so far).
  if (loose.length) {
    const perRow = Math.max(6, Math.floor(Math.max(offsetX, 6 * GAP_X) / GAP_X));
    const y0 = groups.some((g) => g.length > 1) ? maxY + GAP_Y : 0;
    loose.forEach((id, k) => {
      pos[id] = { x: ((k % perRow) + 0.5) * GAP_X, y: y0 + Math.floor(k / perRow) * (GAP_Y * 0.7) };
      maxY = Math.max(maxY, pos[id].y);
    });
    offsetX = Math.max(offsetX, Math.min(loose.length, perRow) * GAP_X);
  }
  return { pos, tree, width: offsetX, height: maxY };
}
