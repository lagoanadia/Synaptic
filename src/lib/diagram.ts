import { BOARD_H, BOARD_W, newShapeId, type Shape } from "@/lib/whiteboard";

// Diagrams the AI spots in the material (a flow, a cycle, a hierarchy…),
// written in the note as a small block:
//
//   <<diagram flow
//   El usuario escribe -> Cambia el estado
//   Cambia el estado -> Se vuelve a llamar
//   >>
//
// "flow" lays the boxes out left → right, "tree" top → bottom. A line
// without "->" is a box on its own. Each block becomes a whiteboard
// (editable boxes joined by arrows), stored in the note as its image.

export type Diagram = { kind: "flow" | "tree"; nodes: string[]; edges: [number, number][] };

const OPEN = /^<<\s*diagram\b\s*(flow|tree)?\s*$/i;
const CLOSE = /^>>\s*$/;
const MAX_NODES = 14;

const cut = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);

export function parseDiagram(kind: string | undefined, lines: string[]): Diagram | null {
  const nodes: string[] = [];
  const edges: [number, number][] = [];
  const idx = (label: string) => {
    const l = cut(label.replace(/^[-*\d.)\s]+/, "").replace(/\*\*/g, "").trim(), 40);
    if (!l) return -1;
    const k = nodes.findIndex((n) => n.toLowerCase() === l.toLowerCase());
    if (k >= 0) return k;
    if (nodes.length >= MAX_NODES) return -1;
    nodes.push(l);
    return nodes.length - 1;
  };
  for (const line of lines) {
    const parts = line.split(/\s*(?:->|→|=>)\s*/).filter((p) => p.trim());
    if (!parts.length) continue;
    const ids = parts.map(idx);
    for (let i = 1; i < ids.length; i++) if (ids[i - 1] >= 0 && ids[i] >= 0 && ids[i - 1] !== ids[i] && !edges.some(([a, b]) => a === ids[i - 1] && b === ids[i])) edges.push([ids[i - 1], ids[i]]);
  }
  if (nodes.length < 2) return null;
  return { kind: kind?.toLowerCase() === "tree" ? "tree" : "flow", nodes, edges };
}

// Levels: how far each box is from a start (a box nothing points to).
// Arrows that go back (a cycle) don't push boxes further.
function levels(d: Diagram): number[] {
  const lv = d.nodes.map(() => -1);
  const into = d.nodes.map((_, i) => d.edges.some(([, b]) => b === i));
  const queue = d.nodes.map((_, i) => i).filter((i) => !into[i]);
  if (!queue.length) queue.push(0);
  for (const s of queue) lv[s] = 0;
  for (let q = 0; q < queue.length; q++) {
    const a = queue[q];
    for (const [x, b] of d.edges) if (x === a && lv[b] < 0) {
      lv[b] = lv[a] + 1;
      queue.push(b);
    }
  }
  // Boxes not reached (a separate cycle): after the rest.
  const top = Math.max(0, ...lv);
  return lv.map((l) => (l < 0 ? top + 1 : l));
}

const PALETTE = [2, 4, 3, 1, 5, 0];

export function layoutDiagram(d: Diagram): Shape[] {
  const lv = levels(d);
  const nLevels = Math.max(...lv) + 1;
  const byLevel = Array.from({ length: nLevels }, (_, l) => d.nodes.map((_, i) => i).filter((i) => lv[i] === l));
  const widest = Math.max(...byLevel.map((l) => l.length));
  const flow = d.kind === "flow";
  // The board grows to fit (it can reach three frames each way).
  const W = Math.max(BOARD_W, flow ? nLevels * 200 : widest * 190);
  const H = Math.max(BOARD_H, flow ? widest * 90 + 70 : nLevels * 110 + 60);
  const fs = 14;
  const boxes: Shape[] = [];
  const texts: Shape[] = [];
  const lines: Shape[] = [];
  const ids: string[] = [];
  d.nodes.forEach((label, i) => {
    const row = byLevel[lv[i]];
    const k = row.indexOf(i);
    const w = Math.min(flow ? 180 : 175, Math.max(90, label.length * fs * 0.56 + 26));
    const h = label.length * fs * 0.56 + 26 > w ? 54 : 40;
    const [cx, cy] = flow
      ? [((lv[i] + 0.5) * W) / nLevels, 50 + ((k + 0.5) * (H - 60)) / row.length]
      : [((k + 0.5) * W) / row.length, 50 + ((lv[i] + 0.5) * (H - 60)) / nLevels];
    const id = newShapeId();
    const g = newShapeId();
    const c = PALETTE[lv[i] % PALETTE.length];
    ids.push(id);
    boxes.push({ t: "rect", c, f: "soft", a: [Math.round(cx - w / 2), Math.round(cy - h / 2)], b: [Math.round(cx + w / 2), Math.round(cy + h / 2)], id, g });
    texts.push({ t: "text", c: 0, a: [Math.round(cx), Math.round(cy)], s: label, fs, mid: true, b: true, g });
  });
  for (const [a, b] of d.edges) {
    // Back arrows (a cycle) curve so they don't run over the boxes.
    const back = lv[b] <= lv[a];
    lines.push({ t: "line", c: 0, a: [0, 0], b: [0, 0], fa: ids[a], fb: ids[b], arrow: "end", ...(back ? { bend: 60 } : {}) });
  }
  return [...lines, ...boxes, ...texts];
}

// Every diagram block in a note → `make(shapes)` (which stores the board
// and returns its URL) → the block becomes the board's image. A block that
// doesn't read as a diagram becomes a plain list of its lines.
export async function diagramsToBoards(content: string, make: (shapes: Shape[]) => Promise<string>): Promise<string> {
  const lines = content.split("\n");
  const out: string[] = [];
  for (let i = 0; i < lines.length; i++) {
    const open = OPEN.exec(lines[i].trim());
    if (!open) {
      out.push(lines[i]);
      continue;
    }
    const body: string[] = [];
    let j = i + 1;
    while (j < lines.length && !CLOSE.test(lines[j].trim())) body.push(lines[j++]);
    i = j;
    const d = parseDiagram(open[1], body.filter((l) => l.trim()));
    if (d) out.push(`![image](${await make(layoutDiagram(d))})`);
    else out.push(...body.filter((l) => l.trim()).map((l) => `- ${l.trim()}`));
  }
  return out.join("\n");
}
