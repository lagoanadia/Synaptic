"use client";

import { useT } from "@/app/LangProvider";
import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { dotState, type MapCluster } from "@/lib/knowledgeMap";

type P = { x: number; y: number; vx: number; vy: number; pinned: boolean };

// Wide rather than tall; the graph is fitted into this box (auto-zoom)
// until you pan or zoom yourself.
const W = 720;
const H = 500;

// One unit's map you can move around (as in the first version): drag a
// dot, drag the background to pan, wheel to zoom, click a dot to open it.
// A small hand-rolled force simulation keeps dots apart and linked ones
// close. Dots: hollow = to learn, filled = known, faded = slipping.
export function DraggableMap({
  cluster,
  currentId,
  onAdd,
}: {
  cluster: MapCluster;
  currentId?: string;
  // The +: type a concept and the AI finds it in the notes. Returns an error.
  onAdd?: (text: string) => Promise<string | null>;
}) {
  const t = useT();
  const router = useRouter();
  const nodes = cluster.nodes;
  const pos = useRef(new Map<string, P>());
  const alpha = useRef(1);
  const [snap, setSnap] = useState<Record<string, { x: number; y: number }>>({});
  const [hover, setHover] = useState<string | null>(null);
  // null = fitted to the graph automatically; set once you pan or zoom.
  const [manual, setView] = useState<{ x: number; y: number; k: number } | null>(null);
  // The whole graph centred in the box, as big as fits (it follows the
  // dots as they settle).
  const fit = useMemo(() => {
    const ps = Object.values(snap);
    if (!ps.length) return { x: 0, y: 0, k: 1 };
    const xs = ps.map((p) => p.x);
    const ys = ps.map((p) => p.y);
    const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    const k = Math.min(1.8, (W - 140) / Math.max(x1 - x0, 1), (H - 80) / Math.max(y1 - y0, 1));
    return { k, x: W / 2 - ((x0 + x1) / 2) * k, y: H / 2 - ((y0 + y1) / 2) * k + 6 };
  }, [snap]);
  const view = manual ?? fit;
  const drag = useRef<{ id: string | null; startX: number; startY: number; moved: boolean; vx: number; vy: number } | null>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const [adding, setAdding] = useState<{ text: string; busy: boolean; error: string | null } | null>(null);
  // Read once (lazy initial state), so render stays pure.
  const [now] = useState(Date.now);

  // Parent → child, plus the links between concepts (same topic in the
  // notes, or saved), once per pair.
  const edges = useMemo(() => {
    const ids = new Set(nodes.map((n) => n.id));
    const seen = new Set<string>();
    const out: { from: string; to: string; tree: boolean }[] = [];
    const push = (from: string, to: string, tree: boolean) => {
      const key = [from, to].sort().join("|");
      if (from === to || !ids.has(from) || !ids.has(to) || seen.has(key)) return;
      seen.add(key);
      out.push({ from, to, tree });
    };
    for (const n of nodes) if (n.parentId) push(n.parentId, n.id, true);
    for (const n of nodes) for (const l of n.links ?? []) push(n.id, l, false);
    return out;
  }, [nodes]);

  // New dots start on a spiral (near their parent if it's placed) and the
  // simulation warms up again.
  useEffect(() => {
    const m = pos.current;
    nodes.forEach((n, i) => {
      if (m.has(n.id)) return;
      const parent = n.parentId ? m.get(n.parentId) : undefined;
      const a = i * 2.39996;
      const r = 30 + 14 * Math.sqrt(i);
      m.set(n.id, {
        x: parent ? parent.x + Math.cos(a) * 50 : W / 2 + Math.cos(a) * r * 1.3,
        y: parent ? parent.y + Math.sin(a) * 50 : H / 2 + Math.sin(a) * r,
        vx: 0,
        vy: 0,
        pinned: false,
      });
    });
    for (const id of [...m.keys()]) if (!nodes.some((n) => n.id === id)) m.delete(id);
    alpha.current = 1;
  }, [nodes]);

  useEffect(() => {
    let raf = 0;
    const step = () => {
      const m = pos.current;
      if (alpha.current > 0.02) {
        const list = [...m.entries()];
        const a = alpha.current;
        for (let i = 0; i < list.length; i++) {
          const p = list[i][1];
          for (let j = i + 1; j < list.length; j++) {
            const q = list[j][1];
            const dx = p.x - q.x || 0.01;
            const dy = p.y - q.y || 0.01;
            const d2 = Math.max(dx * dx + dy * dy, 400);
            // Apart, and a hard push when two dots (or their names) would overlap.
            const f = ((7000 + (d2 < 48 * 48 ? 30000 : 0)) / d2) * a;
            const d = Math.sqrt(d2);
            p.vx += (dx / d) * f;
            p.vy += (dy / d) * f;
            q.vx -= (dx / d) * f;
            q.vy -= (dy / d) * f;
          }
        }
        for (const e of edges) {
          const p = m.get(e.from);
          const q = m.get(e.to);
          if (!p || !q) continue;
          const dx = q.x - p.x;
          const dy = q.y - p.y;
          const d = Math.sqrt(dx * dx + dy * dy) || 1;
          const f = ((d - 150) / d) * 0.04 * a;
          p.vx += dx * f;
          p.vy += dy * f;
          q.vx -= dx * f;
          q.vy -= dy * f;
        }
        for (const [, p] of list) {
          p.vx += (W / 2 - p.x) * 0.005 * a;
          p.vy += (H / 2 - p.y) * 0.006 * a;
          if (p.pinned) {
            p.vx = 0;
            p.vy = 0;
            continue;
          }
          p.vx *= 0.82;
          p.vy *= 0.82;
          p.x += p.vx;
          p.y += p.vy;
        }
        alpha.current *= 0.985;
        setSnap(Object.fromEntries(list.map(([id, p]) => [id, { x: p.x, y: p.y }])));
      }
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [edges]);

  function toGraph(e: React.PointerEvent | React.WheelEvent) {
    const r = svgRef.current!.getBoundingClientRect();
    const sx = ((e.clientX - r.left) / r.width) * W;
    const sy = ((e.clientY - r.top) / r.height) * H;
    return { x: (sx - view.x) / view.k, y: (sy - view.y) / view.k, sx, sy };
  }

  function down(e: React.PointerEvent, id: string | null) {
    e.stopPropagation();
    (e.target as Element).setPointerCapture(e.pointerId);
    const g = toGraph(e);
    drag.current = { id, startX: g.sx, startY: g.sy, moved: false, vx: view.x, vy: view.y };
    if (id) pos.current.get(id)!.pinned = true;
  }

  function move(e: React.PointerEvent) {
    const d = drag.current;
    if (!d) return;
    const g = toGraph(e);
    if (Math.abs(g.sx - d.startX) + Math.abs(g.sy - d.startY) > 4) d.moved = true;
    if (d.id) {
      const p = pos.current.get(d.id)!;
      p.x = g.x;
      p.y = g.y;
      alpha.current = Math.max(alpha.current, 0.3);
    } else {
      setView({ k: view.k, x: d.vx + (g.sx - d.startX), y: d.vy + (g.sy - d.startY) });
    }
  }

  function up() {
    const d = drag.current;
    drag.current = null;
    if (!d?.id) return;
    pos.current.get(d.id)!.pinned = false;
    if (!d.moved) {
      const n = nodes.find((x) => x.id === d.id);
      if (n) router.push(n.href);
    }
  }

  function wheel(e: React.WheelEvent) {
    const g = toGraph(e);
    setView((m) => {
      const v = m ?? view;
      const k = Math.min(3, Math.max(0.4, v.k * (e.deltaY < 0 ? 1.12 : 1 / 1.12)));
      return { k, x: g.sx - ((g.sx - v.x) / v.k) * k, y: g.sy - ((g.sy - v.y) / v.k) * k };
    });
  }

  const color = cluster.color;
  const near = new Set<string>();
  if (hover) for (const e of edges) if (e.from === hover) near.add(e.to);
  else if (e.to === hover) near.add(e.from);

  return (
    <div className="relative overflow-hidden rounded-lg border border-[#f1f1ef] bg-[#fbfbfa]">
      <svg
        ref={svgRef}
        viewBox={`0 0 ${W} ${H}`}
        className="block h-auto w-full cursor-grab touch-none select-none active:cursor-grabbing"
        onPointerDown={(e) => down(e, null)}
        onPointerMove={move}
        onPointerUp={up}
        onWheel={wheel}
        role="img"
        aria-label={t("Mapa de conceptos")}
      >
        <g transform={`translate(${view.x} ${view.y}) scale(${view.k})`}>
          {edges.map((e) => {
            const p = snap[e.from];
            const q = snap[e.to];
            if (!p || !q) return null;
            const lit = hover === e.from || hover === e.to;
            // Same-topic links are a touch lighter than parent → child.
            // A soft curve instead of a straight spike: bowed a little to one
            // side (always the same side, so a hub's lines fan out gently).
            const mx = (p.x + q.x) / 2;
            const my = (p.y + q.y) / 2;
            const bow = 0.18;
            const d = `M${p.x},${p.y} Q${mx - (q.y - p.y) * bow},${my + (q.x - p.x) * bow} ${q.x},${q.y}`;
            return <path key={`${e.from}-${e.to}`} d={d} fill="none" strokeLinecap="round" stroke={lit ? color : "#d8d3c9"} strokeWidth={lit ? 1.6 : 1} strokeOpacity={e.tree || lit ? 1 : 0.45} />;
          })}
          {nodes.map((n) => {
            const p = snap[n.id];
            if (!p) return null;
            const state = dotState(n, now);
            const r = (n.parentId ? (n.depth > 1 ? 6 : 8) : 10) * (hover === n.id ? 1.3 : 1);
            const dim = hover && hover !== n.id && !near.has(n.id);
            const current = n.id === currentId;
            return (
              <g
                key={n.id}
                transform={`translate(${p.x} ${p.y})`}
                opacity={dim ? 0.35 : 1}
                onPointerDown={(e) => down(e, n.id)}
                onPointerEnter={() => setHover(n.id)}
                onPointerLeave={() => setHover(null)}
                className="cursor-pointer"
                role="link"
                aria-label={n.title}
              >
                {current && <circle r={r + 6} fill="none" stroke={color} strokeWidth={1.5} opacity={0.4} />}
                <circle r={r} fill={state === "todo" ? "var(--background)" : color} stroke={color} strokeWidth={1.7} opacity={state === "fading" ? 0.35 : 1} />
                {/* Names stay hidden (they crowded the map): only the open
                    concept's, and the one under the mouse (below, on top). */}
                {current && hover !== n.id && (
                  <text y={r + 14 / view.k} textAnchor="middle" fontSize={12.5 / view.k} fontWeight={600} fill="var(--color-ink)" style={{ pointerEvents: "none", paintOrder: "stroke", stroke: "var(--background)", strokeWidth: 4 / view.k }}>
                    {n.title.length <= 28 ? n.title : `${n.title.slice(0, 27)}…`}
                  </text>
                )}
              </g>
            );
          })}
          {hover && snap[hover] && (() => {
            const n = nodes.find((x) => x.id === hover);
            if (!n) return null;
            const k = view.k;
            const w = (Math.min(n.title.length, 48) * 7 + 22) / k;
            const h = 26 / k;
            const y = snap[hover].y - 16 / k - h;
            return (
              <g style={{ pointerEvents: "none" }}>
                <rect x={snap[hover].x - w / 2} y={y} width={w} height={h} rx={h / 2} fill="#18181b" />
                <text x={snap[hover].x} y={y + h / 2 + 4.5 / k} textAnchor="middle" fontSize={12.5 / k} fontWeight={600} fill="#fff">
                  {n.title.length <= 48 ? n.title : `${n.title.slice(0, 47)}…`}
                </text>
              </g>
            );
          })()}
        </g>
      </svg>
      {onAdd &&
        (adding ? (
          <form
            className="absolute top-2 left-2 flex flex-col gap-1"
            onSubmit={async (e) => {
              e.preventDefault();
              const text = adding.text.trim();
              if (!text || adding.busy) return;
              setAdding({ ...adding, busy: true, error: null });
              const error = await onAdd(text);
              setAdding(error ? { text, busy: false, error } : null);
            }}
          >
            <input
              autoFocus
              value={adding.text}
              disabled={adding.busy}
              onChange={(e) => setAdding({ ...adding, text: e.target.value, error: null })}
              onKeyDown={(e) => e.key === "Escape" && setAdding(null)}
              onBlur={() => !adding.text.trim() && setAdding(null)}
              placeholder={t("Concepto…")}
              aria-label={t("Nuevo concepto")}
              className={`w-56 rounded-md bg-white px-2.5 py-1.5 text-sm shadow-sm outline-none ring-1 ring-border-subtle focus:ring-ink/30 ${adding.busy ? "animate-pulse" : ""}`}
            />
            {adding.error && <span className="max-w-56 text-xs text-red-500">{adding.error}</span>}
          </form>
        ) : (
          <button type="button" onClick={() => setAdding({ text: "", busy: false, error: null })} title={t("Añadir concepto")} aria-label={t("Añadir concepto")} className="absolute top-2 left-2 grid size-8 place-items-center rounded-md bg-white text-lg text-ink-muted shadow-sm hover:text-ink">
            +
          </button>
        ))}
      {manual && (
        <button type="button" onClick={() => setView(null)} title={t("Centrar")} aria-label={t("Centrar")} className="absolute right-2 bottom-2 grid size-8 place-items-center rounded-md bg-white text-ink-muted shadow-sm hover:text-ink">
          ⌖
        </button>
      )}
    </div>
  );
}
