"use client";

import { useT } from "@/app/LangProvider";
import { useEffect, useRef, useState } from "react";
import { NodeViewWrapper, ReactNodeViewRenderer, type NodeViewProps } from "@tiptap/react";
import Image from "@tiptap/extension-image";
import { BOARD_COLORS, FONT_SIZES, colorOf, paintOf, snapBox as alignBox, snapResize, scaleShape, fitInBox, type Box, type Color, type Fill, type Guides, BOARD_H, BOARD_SRC, BOARD_W, WORLD, attachTarget, bendFor, hitShape, lineGeometry, lineMiddle, moveShape, newShapeId, resizeShape, shapeBox, shapeSvg, tooSmall, type Arrow, type LineShape, type Shape } from "@/lib/whiteboard";
import { saveBoard } from "@/app/pursuits/[id]/boards";

type Tool = "select" | "pen" | "line" | "arrow" | "rect" | "ellipse" | "text";
const S = (d: string) => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    {d.split("|").map((x) => (
      <path key={x} d={x} />
    ))}
  </svg>
);
const TOOLS: { id: Tool; label: string; icon: React.ReactNode }[] = [
  { id: "select", label: "Seleccionar", icon: S("M5 3l14 8-6 2-2 6z") },
  { id: "pen", label: "Lápiz", icon: S("M4 20l4-1 11-11-3-3L5 16z|M14 6l3 3") },
  { id: "line", label: "Línea", icon: S("M5 19 19 5") },
  { id: "arrow", label: "Flecha", icon: S("M5 19 19 5|M11 5h8v8") },
  { id: "rect", label: "Rectángulo", icon: S("M5 6h14v12H5z") },
  { id: "ellipse", label: "Círculo", icon: S("M12 5c4.4 0 8 3.1 8 7s-3.6 7-8 7-8-3.1-8-7 3.6-7 8-7Z") },
  { id: "text", label: "Texto", icon: S("M5 6V4h14v2|M12 4v16|M9 20h6") },
];

// Copies of these shapes, a little down and to the right: new ids, the
// copies' lines stuck to the copies, and their own group if they had one.
function duplicateShapes(shapes: Shape[], picked: number[]): Shape[] {
  const ids = new Map<string, string>();
  const groups = new Map<string, string>();
  for (const i of picked) {
    const sh = shapes[i];
    if ("id" in sh && sh.id) ids.set(sh.id, newShapeId());
    if (sh.g && !groups.has(sh.g)) groups.set(sh.g, newShapeId());
  }
  return picked.map((i) => {
    const sh = moveShape(shapes[i], 20, 20, true);
    const out = { ...sh } as Shape & { id?: string; fa?: string; fb?: string };
    if (out.id) out.id = ids.get(out.id);
    if (out.g) out.g = groups.get(out.g);
    if (out.t === "line") {
      if (out.fa) out.fa = ids.get(out.fa);
      if (out.fb) out.fb = ids.get(out.fb);
      if (!out.fa) delete out.fa;
      if (!out.fb) delete out.fb;
    }
    return out as Shape;
  });
}

// Copied shapes (Ctrl+C or the right-click menu), shared by every board on
// the page, so you can paste into another one.
let boardClipboard: Shape[] = [];

// Delete these shapes; lines stuck to them stay where they were drawn, loose.
function removeShapes(shapes: Shape[], gone: number[]): Shape[] {
  const ids = new Set(gone.map((i) => shapes[i]).flatMap((sh) => (sh && "id" in sh && sh.id ? [sh.id] : [])));
  return shapes
    .filter((_, i) => !gone.includes(i))
    .map((sh) => {
      if (sh.t !== "line" || (!ids.has(sh.fa ?? "") && !ids.has(sh.fb ?? ""))) return sh;
      const g = lineGeometry(sh, shapes);
      const { fa, fb, ...free } = sh;
      return { ...free, ...(fa && !ids.has(fa) ? { fa } : {}), ...(fb && !ids.has(fb) ? { fb } : {}), a: [Math.round(g.A[0]), Math.round(g.A[1])] as [number, number], b: [Math.round(g.B[0]), Math.round(g.B[1])] as [number, number] };
    });
}

// Text size and style: A− / size / A+, bold, italic. Used on a selected text
// and (for the next one) while the text tool is on.
function TextMenu({ fs, b, i, onFs, onB, onI }: { fs: number; b: boolean; i: boolean; onFs: (v: number) => void; onB: () => void; onI: () => void }) {
  const t = useT();
  const smaller = [...FONT_SIZES].reverse().find((x) => x < fs) ?? FONT_SIZES[0];
  const bigger = FONT_SIZES.find((x) => x > fs) ?? FONT_SIZES[FONT_SIZES.length - 1];
  const btn = (on: boolean) => `grid size-7 place-items-center rounded-md text-[13px] ${on ? "bg-chip text-ink" : "text-ink-muted hover:bg-chip hover:text-ink"}`;
  const keep = (e: React.MouseEvent) => e.preventDefault();
  return (
    <span className="flex items-center gap-0.5" onMouseDown={keep}>
      <button type="button" title={t("Letra más pequeña")} aria-label={t("Letra más pequeña")} onClick={() => onFs(smaller)} className={`${btn(false)} text-[11px] font-bold`}>A−</button>
      <span className="min-w-6 text-center text-xs text-ink-muted tabular-nums">{fs}</span>
      <button type="button" title={t("Letra más grande")} aria-label={t("Letra más grande")} onClick={() => onFs(bigger)} className={`${btn(false)} font-bold`}>A+</button>
      <button type="button" title={t("Negrita (Ctrl+B)")} aria-label={t("Negrita (Ctrl+B)")} aria-pressed={b} onClick={onB} className={`${btn(b)} font-extrabold`}>B</button>
      <button type="button" title={t("Cursiva (Ctrl+I)")} aria-label={t("Cursiva (Ctrl+I)")} aria-pressed={i} onClick={onI} className={`${btn(i)} italic`}>I</button>
    </span>
  );
}

// A whiteboard inside a page: draw with pen, line, rectangle, circle or
// text in four colours; saves itself a moment after each change.
// done: ✓ pressed, so only the drawing shows (no toolbar, grid or frame);
// a click on it goes back to editing.
function Board({ id, done, setDone }: { id: string; done: boolean; setDone: (v: boolean) => void }) {
  const t = useT();
  const [shapes, setShapes] = useState<Shape[] | null>(null);
  const [tool, setTool] = useState<Tool>("pen");
  const [color, setColor] = useState<Color>(0);
  const [palette, setPalette] = useState(false);
  // Auto-align while dragging (lines up with other shapes); Ctrl while dragging
  // moves freely. Remembered on this device.
  const [snapOn, setSnapOn] = useState(true);
  useEffect(() => {
    try {
      if (localStorage.getItem("board-snap") === "off") setSnapOn(false);
    } catch {}
  }, []);
  const toggleSnap = () =>
    setSnapOn((on) => {
      try {
        localStorage.setItem("board-snap", on ? "off" : "on");
      } catch {}
      return !on;
    });
  const [guides, setGuides] = useState<Guides | null>(null);
  // Size and style for the next text (and what the text menu shows while the text tool is on).
  const [textStyle, setTextStyle] = useState<{ fs: number; b: boolean; i: boolean }>({ fs: 20, b: false, i: false });
  // Fill for boxes and circles: none → soft tint → solid.
  const [fill, setFill] = useState<Fill | null>(null);
  const pickFill = () => {
    const next: Fill | null = fill === null ? "soft" : fill === "soft" ? "solid" : null;
    setFill(next);
    const fillable = (sh: Shape) => sh.t === "rect" || sh.t === "ellipse";
    const set = (sh: Shape): Shape => {
      if (sh.t !== "rect" && sh.t !== "ellipse") return sh;
      const { f: _f, ...rest } = sh;
      void _f;
      return next ? { ...rest, f: next } : rest;
    };
    const targets = many.length ? many : selected !== null ? [selected] : [];
    if (shapes && targets.some((i) => shapes[i] && fillable(shapes[i]))) commit(shapes.map((sh, j) => (targets.includes(j) ? set(sh) : sh)));
  };
  const pick = (c: Color) => {
    setColor(c);
    // A text being written takes the colour too.
    const writing = typingRef.current;
    if (writing) return setTyping({ ...writing, c });
    if (many.length && shapes) commit(shapes.map((sh, j) => (many.includes(j) ? { ...sh, c } : sh)));
    else if (selected !== null && shapes?.[selected]) commit(shapes.map((sh, j) => (j === selected ? { ...sh, c } : sh)));
  };
  const [draft, setDraft] = useState<Shape | null>(null);
  const svg = useRef<SVGSVGElement>(null);
  // The last pointer-down with the select tool, to spot a double-click.
  const lastDown = useRef({ t: 0, x: 0, y: 0, clean: false });
  const wrap = useRef<HTMLDivElement>(null);
  const [view, setView] = useState({ x: 0, y: 0, z: 1 });
  // A narrow board (in a column) is taller for its width, so there's room to draw.
  const [narrow, setNarrow] = useState(false);
  const frameH = narrow ? Math.round(BOARD_W * 0.75) : BOARD_H;
  const frameRef = useRef(frameH);
  useEffect(() => {
    frameRef.current = frameH;
  }, [frameH]);
  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setNarrow(e.contentRect.width < 520));
    ro.observe(el);
    return () => ro.disconnect();
  }, [shapes === null, done]);
  const [panning, setPanning] = useState<{ sx: number; sy: number; vx: number; vy: number } | null>(null);
  // Space held: dragging moves around the board instead of selecting.
  const spaceDown = useRef(false);
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.code === "Space" && !(e.target as HTMLElement)?.closest?.("input, textarea, [contenteditable=true]")) spaceDown.current = true;
    };
    const up = (e: KeyboardEvent) => {
      if (e.code === "Space") spaceDown.current = false;
    };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
    };
  }, []);
  // Select tool: the chosen shape, and what a drag on it does.
  const [selected, setSelected] = useState<number | null>(null);
  // Several shapes at once (Shift + click, Shift + drag a box, or a group).
  const [many, setMany] = useState<number[]>([]);
  const [manyMove, setManyMove] = useState<{ from: [number, number]; dx: number; dy: number } | null>(null);
  // Several selected shapes resized together from the selection's corner.
  const [manyResize, setManyResize] = useState<{ box: Box; kx: number; ky: number } | null>(null);
  const [marquee, setMarquee] = useState<{ a: [number, number]; b: [number, number] } | null>(null);
  const [moving, setMoving] = useState<{ kind: "move" | "resize" | "endA" | "endB" | "bend"; from: [number, number]; orig: Shape; live: Shape; riders?: number[] } | null>(null);
  // A line end over a shape it would stick to (highlighted while drawing).
  const [snap, setSnap] = useState<number | null>(null);
  // Typing on the board, Canva-style: a box right where you clicked.
  // `edit` = index of the text being changed (it's hidden meanwhile).
  const [typing, setTypingState] = useState<{ x: number; y: number; value: string; c: Color; edit: number | null; k: number; fs?: number; mid?: boolean; id?: string; b?: boolean; i?: boolean } | null>(null);
  // Mirrors `typing` so a click outside and the box's blur save it only once.
  const typingRef = useRef(typing);
  const setTyping = (v: typeof typing) => {
    typingRef.current = v;
    setTypingState(v);
  };
  const saveTimer = useRef<number | null>(null);

  useEffect(() => {
    fetch(`/api/boards/${id}?json=1`)
      .then((r) => (r.ok ? r.json() : []))
      .then((s: Shape[]) => setShapes(s))
      .catch(() => setShapes([]));
  }, [id]);

  // A line end dropped on a box/circle/text sticks to it (the shape gets an id).
  const stick = (list: Shape[], line: LineShape, end: "a" | "b", p: [number, number]): { list: Shape[]; line: LineShape } => {
    const key = end === "a" ? "fa" : "fb";
    const other = end === "a" ? line.fb : line.fa;
    const i = attachTarget(list, p);
    const target = i >= 0 ? list[i] : null;
    const { [key]: _old, ...rest } = line;
    void _old;
    if (!target || target.t === "line" || target.t === "pen") return { list, line: rest };
    let id = "id" in target ? target.id : undefined;
    if (id && id === other) return { list, line: rest };
    if (!id) {
      id = newShapeId();
      list = list.map((sh, j) => (j === i ? ({ ...sh, id } as Shape) : sh));
    }
    return { list, line: { ...rest, [key]: id } };
  };

  // Ctrl/⌘ + scroll (or a trackpad pinch) zooms toward the cursor; plain scroll
  // still scrolls the page.
  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      const r = el.getBoundingClientRect();
      setView((v) => {
        const z = Math.max(0.5, Math.min(4, v.z * Math.exp(-e.deltaY * 0.01)));
        const fx = (e.clientX - r.left) / r.width;
        const fy = (e.clientY - r.top) / r.height;
        const bx = v.x + fx * (BOARD_W / v.z);
        const by = v.y + fy * (frameRef.current / v.z);
        const nz = { z, x: bx - fx * (BOARD_W / z), y: by - fy * (frameRef.current / z) };
        return { z: nz.z, x: Math.max(WORLD.x0, Math.min(WORLD.x1 - BOARD_W / z, nz.x)), y: Math.max(WORLD.y0, Math.min(WORLD.y1 - frameRef.current / z, nz.y)) };
      });
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [shapes === null]);

  const commit = (next: Shape[]) => {
    setShapes(next);
    if (saveTimer.current) window.clearTimeout(saveTimer.current);
    saveTimer.current = window.setTimeout(() => saveBoard(id, next), 600);
  };
  // What's selected right now: several, or one shape with what sits inside
  // it (a box's label goes along).
  const pickedNow = (): number[] => {
    if (!shapes) return [];
    if (many.length) return many;
    if (selected === null || !shapes[selected]) return [];
    const own = shapes[selected];
    const ob = own.t === "rect" || own.t === "ellipse" ? shapeBox(own) : null;
    const inside = ob
      ? shapes.flatMap((sh, j) => {
          if (j === selected || sh.t === "line") return [];
          const b = shapeBox(sh);
          return b.x0 >= ob.x0 - 2 && b.x1 <= ob.x1 + 2 && b.y0 >= ob.y0 - 2 && b.y1 <= ob.y1 + 2 ? [j] : [];
        })
      : [];
    return [selected, ...inside];
  };
  const copyShapes = (picked: number[]) => {
    if (shapes) boardClipboard = picked.map((i) => shapes[i]);
  };
  const cutShapes = (picked: number[], keep = true) => {
    if (!shapes) return;
    if (keep) copyShapes(picked);
    commit(removeShapes(shapes, picked));
    setSelected(null);
    setMany([]);
  };
  // Paste: a little down-right of the copied shapes (each paste a bit
  // further), or with its top-left corner at `at` (right-click). The pasted
  // shapes end up selected.
  const pasteShapes = (at: [number, number] | null = null, ready?: Shape[]) => {
    if (!shapes) return;
    const source = ready ?? duplicateShapes(boardClipboard, boardClipboard.map((_, i) => i));
    if (!source.length) return;
    let copies = source;
    if (at) {
      const b = copies.map((sh) => shapeBox(sh, copies)).reduce((u, k) => ({ x0: Math.min(u.x0, k.x0), y0: Math.min(u.y0, k.y0), x1: 0, y1: 0 }));
      copies = copies.map((sh) => moveShape(sh, at[0] - b.x0, at[1] - b.y0, true));
    }
    if (!ready) boardClipboard = copies;
    commit([...shapes, ...copies]);
    const idx = copies.map((_, k) => shapes.length + k);
    setTool("select");
    if (idx.length === 1) {
      setMany([]);
      setSelected(idx[0]);
    } else {
      setSelected(null);
      setMany(idx);
    }
  };
  // Right-click: copy, cut, paste, duplicate, delete.
  const [menu, setMenu] = useState<{ x: number; y: number; p: [number, number] } | null>(null);

  // Ctrl/⌘ + B or I on a selected text: bold / italic. Only while you're working
  // on this board (the last click was inside it), so the page's own text isn't touched.
  const active = useRef(false);
  useEffect(() => {
    const down = (e: PointerEvent) => {
      active.current = !!wrap.current?.contains(e.target as Node);
    };
    const key = (e: KeyboardEvent) => {
      if (!active.current || typing || !shapes) return;
      // Typing in a field, or in an editor that isn't this board's page: not
      // for the board. (The page's editor keeps the focus while you use the
      // board inside it, so that one is fine.)
      const tgt = e.target as HTMLElement | null;
      if (tgt?.closest?.("input, textarea")) return;
      if (tgt?.isContentEditable && !(wrap.current && tgt.contains(wrap.current))) return;
      const mod = e.ctrlKey || e.metaKey;
      const k0 = e.key.toLowerCase();
      const picked = pickedNow();
      const act = (fn: () => void) => {
        e.preventDefault();
        e.stopPropagation();
        fn();
      };
      if (mod && k0 === "c" && picked.length) return act(() => copyShapes(picked));
      if (mod && k0 === "x" && picked.length) return act(() => cutShapes(picked));
      if (mod && k0 === "v" && boardClipboard.length) return act(() => pasteShapes());
      if (mod && k0 === "d" && picked.length) return act(() => pasteShapes(null, duplicateShapes(shapes, picked)));
      if (!mod && (e.key === "Delete" || e.key === "Backspace") && picked.length) return act(() => cutShapes(picked, false));
      if (selected === null || !mod) return;
      const cur = shapes[selected];
      const k = e.key.toLowerCase();
      if (cur?.t !== "text" || (k !== "b" && k !== "i")) return;
      e.preventDefault();
      e.stopPropagation();
      commit(shapes.map((sh, j) => (j === selected ? ({ ...sh, ...(k === "b" ? { b: !cur.b } : { i: !cur.i }) } as Shape) : sh)));
    };
    window.addEventListener("pointerdown", down, true);
    window.addEventListener("keydown", key, true);
    return () => {
      window.removeEventListener("pointerdown", down, true);
      window.removeEventListener("keydown", key, true);
    };
  });
  // Zoom (50%-400%) and pan: the part of the board on screen.
  const vbW = BOARD_W / view.z;
  const vbH = frameH / view.z;
  const fitView = (v: { x: number; y: number; z: number }) => {
    const z = Math.max(0.5, Math.min(4, v.z));
    return { z, x: Math.max(WORLD.x0, Math.min(WORLD.x1 - BOARD_W / z, v.x)), y: Math.max(WORLD.y0, Math.min(WORLD.y1 - frameH / z, v.y)) };
  };
  // Zoom keeping the board point under (fx, fy) — 0..1 of the box — in place.
  const zoomAt = (factor: number, fx = 0.5, fy = 0.5) =>
    setView((v) => {
      const z = Math.max(0.5, Math.min(4, v.z * factor));
      const px = v.x + fx * (BOARD_W / v.z);
      const py = v.y + fy * (frameH / v.z);
      return fitView({ z, x: px - fx * (BOARD_W / z), y: py - fy * (frameH / z) });
    });
  const px = (x: number) => `${((x - view.x) / vbW) * 100}%`;
  const py = (y: number) => `${((y - view.y) / vbH) * 100}%`;
  const sw = (w: number) => `${(w / vbW) * 100}%`;
  const sh = (h: number) => `${(h / vbH) * 100}%`;
  const at = (e: React.PointerEvent): [number, number] => {
    const r = svg.current!.getBoundingClientRect();
    return [Math.round(view.x + ((e.clientX - r.left) / r.width) * vbW), Math.round(view.y + ((e.clientY - r.top) / r.height) * vbH)];
  };

  const finishTyping = () => {
    const typing = typingRef.current;
    if (!typing || !shapes) return;
    typingRef.current = null;
    const value = typing.value.trim().slice(0, 120);
    const rest = typing.edit === null ? shapes : shapes.filter((_, i) => i !== typing.edit);
    const at = typing.edit === null ? rest.length : typing.edit;
    const shape: Shape = { t: "text", c: typing.c, a: [typing.x, typing.y], s: value, ...(typing.fs && typing.fs !== 20 ? { fs: typing.fs } : {}), ...(typing.mid ? { mid: true } : {}), ...(typing.id ? { id: typing.id } : {}), ...(typing.b ? { b: true } : {}), ...(typing.i ? { i: true } : {}) };
    const next = value ? [...rest.slice(0, at), shape, ...rest.slice(at)] : rest;
    setTyping(null);
    if (value || typing.edit !== null) commit(next);
  };

  if (!shapes) return <div className="h-40 animate-pulse rounded-xl bg-chip" />;
  const visible = typing?.edit != null ? shapes.filter((_, i) => i !== typing.edit) : shapes;
  // How far the dragged box has gone (its riders move the same).
  const riderShift = (() => {
    if (moving?.kind !== "move" || !moving.riders?.length) return [0, 0];
    const a = shapeBox(moving.orig);
    const b = shapeBox(moving.live);
    return [b.x0 - a.x0, b.y0 - a.y0];
  })();
  const rider = (sh: Shape) => (moving?.kind === "resize" ? fitInBox(sh, shapeBox(moving.orig), shapeBox(moving.live)) : moveShape(sh, riderShift[0], riderShift[1], true));
  const shown = moving && selected !== null ? visible.map((sh, i) => (i === selected ? moving.live : moving.riders?.includes(i) ? rider(sh) : sh)) : manyMove ? visible.map((sh, i) => (many.includes(i) ? moveShape(sh, manyMove.dx, manyMove.dy, true) : sh)) : manyResize ? visible.map((sh, i) => (many.includes(i) ? scaleShape(sh, [manyResize.box.x0, manyResize.box.y0], manyResize.kx, manyResize.ky) : sh)) : visible;
  const manyBox = many.length > 1 && many.every((i) => shown[i]) ? many.map((i) => shapeBox(shown[i], shown)).reduce((u, b) => ({ x0: Math.min(u.x0, b.x0), y0: Math.min(u.y0, b.y0), x1: Math.max(u.x1, b.x1), y1: Math.max(u.y1, b.y1) })) : null;
  const grouped = !!manyBox && !!shapes[many[0]]?.g && many.every((i) => shapes[i]?.g === shapes[many[0]].g);
  const all = draft ? [...shown, draft] : shown;
  const sel = selected !== null ? shown[selected] : undefined;
  // The toolbar shows what's selected: its colour and fill (else what you'd draw with).
  const selOne = selected !== null ? shapes[selected] : many.length ? shapes[many[0]] : undefined;
  const shownColor: Color = typing ? typing.c : selOne ? selOne.c : color;
  const shownFill: Fill | null = selOne ? (selOne.t === "rect" || selOne.t === "ellipse" ? (selOne.f ?? null) : null) : fill;
  const editText = (i: number, patch: { fs?: number; b?: boolean; i?: boolean }) => {
    const cur = shapes[i];
    if (cur?.t !== "text") return;
    commit(shapes.map((sh, j) => (j === i ? ({ ...sh, ...patch } as Shape) : sh)));
  };
  // Double-click with the select tool: a text opens for editing, a box lets you
  // write in it. (Detected on the second pointer-down: the browser's own
  // dblclick doesn't arrive on this SVG.) Returns whether it started typing.
  const editAt = (clientX: number, clientY: number): boolean => {
    const r = svg.current!.getBoundingClientRect();
    const p: [number, number] = [Math.round(view.x + ((clientX - r.left) / r.width) * vbW), Math.round(view.y + ((clientY - r.top) / r.height) * vbH)];
    const hit = hitShape(shapes, p);
    if (hit < 0) return false;
    const cur = shapes[hit];
    const k = r.width / vbW;
    if (cur.t === "text") {
      setSelected(null);
      setMany([]);
      setTyping({ x: cur.a[0], y: cur.a[1], value: cur.s, c: cur.c, edit: hit, k, fs: cur.fs, mid: cur.mid, id: cur.id, b: cur.b, i: cur.i });
      return true;
    }
    if (cur.t !== "rect" && cur.t !== "ellipse") return false;
    const b = shapeBox(cur);
    const inside = shapes.findIndex((sh) => {
      if (sh.t !== "text") return false;
      const tb = shapeBox(sh);
      return tb.x0 >= b.x0 - 2 && tb.x1 <= b.x1 + 2 && tb.y0 >= b.y0 - 2 && tb.y1 <= b.y1 + 2;
    });
    setSelected(null);
    setMany([]);
    const tx = inside >= 0 ? shapes[inside] : null;
    if (tx && tx.t === "text") setTyping({ x: tx.a[0], y: tx.a[1], value: tx.s, c: tx.c, edit: inside, k, fs: tx.fs, mid: tx.mid, id: tx.id, b: tx.b, i: tx.i });
    else setTyping({ x: Math.round((b.x0 + b.x1) / 2), y: Math.round((b.y0 + b.y1) / 2), value: "", c: cur.c, edit: null, k, fs: textStyle.fs, mid: true, b: textStyle.b, i: textStyle.i });
    return true;
  };
  // Nudge for a dragged box so it lines up with the others; none with Ctrl held or when off.
  const snapShift = (box: Box, skip: number[], e: React.PointerEvent): [number, number] => {
    if (!snapOn || e.ctrlKey || e.metaKey) {
      setGuides(null);
      return [0, 0];
    }
    // Targets: every other shape except lines, and except labels (a text inside a box).
    const holders = shapes.flatMap((sh) => (sh.t === "rect" || sh.t === "ellipse" ? [shapeBox(sh)] : []));
    const others = shapes.flatMap((sh, i) => {
      if (skip.includes(i) || sh.t === "line") return [];
      const b = shapeBox(sh, shapes);
      const label = sh.t === "text" && holders.some((h) => b.x0 >= h.x0 - 2 && b.x1 <= h.x1 + 2 && b.y0 >= h.y0 - 2 && b.y1 <= h.y1 + 2);
      return label ? [] : [b];
    });
    const r = alignBox(box, others, 8 / view.z);
    setGuides(r.guides.x.length || r.guides.y.length ? r.guides : null);
    return [r.dx, r.dy];
  };
  const box = sel ? shapeBox(sel, shown) : null;
  const geo = sel?.t === "line" ? lineGeometry(sel, shown) : null;
  const middle = sel?.t === "line" ? lineMiddle(sel, shown) : null;
  const snapBox = snap !== null && shapes[snap] ? shapeBox(shapes[snap]) : null;

  if (done && shapes.length) {
    // Just the drawing, cut to what's drawn, at the size it was drawn.
    const b = shapes.map((x) => shapeBox(x, shapes)).reduce((u, k) => ({ x0: Math.min(u.x0, k.x0), y0: Math.min(u.y0, k.y0), x1: Math.max(u.x1, k.x1), y1: Math.max(u.y1, k.y1) }));
    const m = 12;
    const w = Math.round(b.x1 - b.x0 + m * 2);
    const h = Math.round(b.y1 - b.y0 + m * 2);
    return (
      <div className="my-2" contentEditable={false} data-board title={t("Clic para editar")}>
        <svg
          viewBox={`${Math.round(b.x0 - m)} ${Math.round(b.y0 - m)} ${w} ${h}`}
          role="img"
          aria-label={t("Pizarra")}
          onClick={() => setDone(false)}
          className="mx-auto block h-auto cursor-pointer"
          // The same scale as while drawing it: the board's frame (BOARD_W)
          // fills the width it sits in (a column too), so the drawing takes
          // its share of that, and never grows past it.
          style={{ width: `${Math.min(100, (w / BOARD_W) * 100)}%` }}
          dangerouslySetInnerHTML={{ __html: shapes.map((x) => shapeSvg(x, shapes, true)).join("") }}
        />
      </div>
    );
  }

  return (
    <div ref={wrap} className="relative my-2 overflow-hidden rounded-xl border border-border-subtle bg-white" contentEditable={false} data-board>
      {/* Tools above the drawing, never over it: in a narrow column they
          wrap onto a second line instead of covering the board. */}
      <div className="relative z-10 flex flex-wrap items-center gap-0.5 border-b border-border-subtle bg-white p-1" data-no-print>
        {TOOLS.map((item) => (
          <button key={item.id} type="button" title={t(item.label)} aria-label={t(item.label)} aria-pressed={tool === item.id} onClick={() => {
              setTool(item.id);
              if (item.id !== "select") {
                setSelected(null);
                setMany([]);
              }
            }} className={`grid size-8 place-items-center rounded-lg ${tool === item.id ? "bg-chip text-ink" : "text-ink-muted hover:text-ink"}`}>
            {item.icon}
          </button>
        ))}
        <span className="mx-1 h-5 w-px bg-border-subtle" />
        <span className="relative">
          <button type="button" title={t("Color")} aria-label={t("Color")} aria-expanded={palette} onMouseDown={(e) => e.preventDefault()} onClick={() => setPalette((o) => !o)} className="grid size-8 place-items-center rounded-lg hover:bg-chip">
            <span className="size-5 rounded-full shadow-[inset_0_0_0_1px_rgba(0,0,0,.15)]" style={{ background: paintOf(shownColor) }} />
          </button>
        </span>
        <button type="button" title={t("Relleno")} aria-label={t("Relleno")} onMouseDown={(e) => e.preventDefault()} onClick={pickFill} className="grid size-8 place-items-center rounded-lg hover:bg-chip">
          <span className="size-[18px] rounded-[5px] border-2" style={{ borderColor: paintOf(shownColor), background: shownFill === "solid" ? paintOf(shownColor) : shownFill === "soft" ? `color-mix(in srgb, ${paintOf(shownColor)} 18%, transparent)` : "transparent" }} />
        </button>
        <button type="button" title={t("Alineación automática (Ctrl al arrastrar: libre)")} aria-label={t("Alineación automática")} aria-pressed={snapOn} onClick={toggleSnap} className={`grid size-8 place-items-center rounded-lg ${snapOn ? "bg-chip text-ink" : "text-ink-muted hover:text-ink"}`}>
          {S("M5 3v8a7 7 0 0 0 14 0V3|M5 7h4|M15 7h4")}
        </button>
        {tool === "text" && (
          <>
            <span className="mx-1 h-5 w-px bg-border-subtle" />
            <TextMenu
              fs={typing?.fs ?? textStyle.fs}
              b={typing ? !!typing.b : textStyle.b}
              i={typing ? !!typing.i : textStyle.i}
              onFs={(v) => {
                setTextStyle((x) => ({ ...x, fs: v }));
                if (typing) setTyping({ ...typing, fs: v });
              }}
              onB={() => {
                setTextStyle((x) => ({ ...x, b: !(typing ? !!typing.b : x.b) }));
                if (typing) setTyping({ ...typing, b: !typing.b });
              }}
              onI={() => {
                setTextStyle((x) => ({ ...x, i: !(typing ? !!typing.i : x.i) }));
                if (typing) setTyping({ ...typing, i: !typing.i });
              }}
            />
          </>
        )}
        <span className="mx-1 h-5 w-px bg-border-subtle" />
        <button type="button" title={t("Deshacer")} aria-label={t("Deshacer")} disabled={!shapes.length} onClick={() => commit(shapes.slice(0, -1))} className="grid size-8 place-items-center rounded-lg text-ink-muted hover:text-ink disabled:opacity-30">
          {S("M9 14 4 9l5-5|M4 9h10a6 6 0 0 1 0 12h-3")}
        </button>
        <button
          type="button"
          title={t("Listo")}
          aria-label={t("Listo")}
          disabled={!shapes.length}
          onClick={() => {
            if (saveTimer.current) window.clearTimeout(saveTimer.current);
            saveBoard(id, shapes);
            setSelected(null);
            setMany([]);
            setPalette(false);
            setDone(true);
          }}
          className="ml-0.5 grid size-8 place-items-center rounded-lg bg-ink text-white hover:opacity-90 disabled:opacity-30"
        >
          {S("M5 12.5l4.5 4.5L19 7.5")}
        </button>
        <span className="ml-auto flex items-center gap-0.5 text-xs text-ink-muted">
          <button type="button" onClick={() => zoomAt(1 / 1.25)} disabled={view.z <= 0.5} aria-label={t("Alejar")} title={t("Alejar")} className="grid size-7 place-items-center rounded-full hover:bg-chip disabled:opacity-30">−</button>
          <button type="button" onClick={() => setView({ x: 0, y: 0, z: 1 })} title={t("Ver todo")} className="min-w-11 rounded-full px-1.5 py-1 tabular-nums hover:bg-chip">{Math.round(view.z * 100)}%</button>
          <button type="button" onClick={() => zoomAt(1.25)} disabled={view.z >= 4} aria-label={t("Acercar")} title={t("Acercar")} className="grid size-7 place-items-center rounded-full hover:bg-chip disabled:opacity-30">+</button>
        </span>
        {/* The colours: their own line under the tools (a pop-up got cut off
            in a narrow column). */}
        {palette && (
            <span className="flex basis-full flex-wrap items-center gap-1.5 border-t border-border-subtle px-1.5 pt-1.5 pb-0.5">
              {BOARD_COLORS.map((_, i) => i as Color).map((c) => (
                <button
                  key={String(c)}
                  type="button"
                  aria-label={colorOf(c)}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    pick(c);
                    setPalette(false);
                  }}
                  className={`size-6 shrink-0 rounded-full shadow-[inset_0_0_0_1px_rgba(0,0,0,.12)] ${colorOf(c) === colorOf(shownColor) ? "ring-2 ring-ink ring-offset-2" : ""}`}
                  style={{ background: paintOf(c) }}
                />
              ))}
            </span>
          )}
      </div>
      <div className="relative">
      <svg
        ref={svg}
        viewBox={`${view.x} ${view.y} ${vbW} ${vbH}`}
        className="block w-full touch-none select-none"
        style={{ aspectRatio: `${BOARD_W}/${frameH}`, backgroundImage: "radial-gradient(#dcdad5 1px, transparent 1px)", backgroundSize: "18px 18px", cursor: tool === "text" ? "text" : tool === "select" ? (panning ? "grabbing" : moving ? "move" : "default") : "crosshair" }}
        onContextMenu={(e) => {
          e.preventDefault();
          const r = svg.current!.getBoundingClientRect();
          const p: [number, number] = [Math.round(view.x + ((e.clientX - r.left) / r.width) * vbW), Math.round(view.y + ((e.clientY - r.top) / r.height) * vbH)];
          // On a shape that isn't selected: select it (with its group).
          const hit = hitShape(shapes, p);
          if (hit >= 0 && !many.includes(hit) && selected !== hit) {
            const group = shapes[hit].g ? shapes.flatMap((sh, j) => (sh.g === shapes[hit].g ? [j] : [])) : [hit];
            setSelected(group.length === 1 ? hit : null);
            setMany(group.length > 1 ? group : []);
          } else if (hit < 0) {
            setSelected(null);
            setMany([]);
          }
          setMenu({ x: e.clientX - r.left, y: e.clientY - r.top, p });
        }}
        onPointerDown={(e) => {
          // The right button opens the menu (onContextMenu), it doesn't draw.
          if (e.button === 2) return;
          setMenu(null);
          const p = at(e);
          if (tool === "select") {
            // Second quick click on a text or box: edit it.
            const prev = lastDown.current;
            lastDown.current = { t: e.timeStamp, x: e.clientX, y: e.clientY, clean: false };
            if (prev.clean && e.timeStamp - prev.t < 400 && Math.hypot(e.clientX - prev.x, e.clientY - prev.y) < 6) {
              lastDown.current.t = 0;
              if (editAt(e.clientX, e.clientY)) {
                e.preventDefault();
                return;
              }
            }
            // The corner of a multi-selection: resize them all together.
            if (manyBox && Math.hypot(p[0] - (manyBox.x1 + 8), p[1] - (manyBox.y1 + 8)) <= 14) {
              (e.target as Element).setPointerCapture?.(e.pointerId);
              return setManyResize({ box: manyBox, kx: 1, ky: 1 });
            }
            // On the corner handle: resize. On a shape: pick it and move it.
            const cur = selected !== null ? shapes[selected] : null;
            if (cur?.t === "line") {
              const g = lineGeometry(cur, shapes);
              const m = lineMiddle(cur, shapes);
              const near = (q: [number, number]) => Math.hypot(p[0] - q[0], p[1] - q[1]) <= 12;
              const kind = near(m) ? "bend" : near(g.B) ? "endB" : near(g.A) ? "endA" : null;
              if (kind) {
                (e.target as Element).setPointerCapture?.(e.pointerId);
                return setMoving({ kind, from: p, orig: cur, live: cur });
              }
            }
            if (cur && cur.t !== "line") {
              const b = shapeBox(cur);
              if (cur.t !== "text" && Math.hypot(p[0] - b.x1, p[1] - b.y1) <= 14) {
                (e.target as Element).setPointerCapture?.(e.pointerId);
                // What's inside a box or circle (its text…) follows the resize.
                const riders =
                  cur.t === "rect" || cur.t === "ellipse"
                    ? shapes.flatMap((sh, j) => {
                        if (j === selected || sh.t === "line") return [];
                        const k = shapeBox(sh);
                        return k.x0 >= b.x0 - 2 && k.x1 <= b.x1 + 2 && k.y0 >= b.y0 - 2 && k.y1 <= b.y1 + 2 ? [j] : [];
                      })
                    : [];
                return setMoving({ kind: "resize", from: p, orig: cur, live: cur, riders });
              }
            }
            const hit = hitShape(shapes, p);
            (e.target as Element).setPointerCapture?.(e.pointerId);
            const groupOf = (i: number) => (shapes[i].g ? shapes.flatMap((sh, j) => (sh.g === shapes[i].g ? [j] : [])) : [i]);
            if (e.shiftKey) {
              // Shift: add to / take out of the selection, or drag a box.
              if (hit < 0) return setMarquee({ a: p, b: p });
              const current = many.length ? many : selected !== null ? groupOf(selected) : [];
              const these = groupOf(hit);
              const next = these.every((i) => current.includes(i)) ? current.filter((i) => !these.includes(i)) : [...new Set([...current, ...these])];
              setSelected(next.length === 1 ? next[0] : null);
              setMany(next.length > 1 ? next : []);
              return;
            }
            if (hit >= 0) {
              const these = many.includes(hit) ? many : groupOf(hit);
              if (these.length > 1) {
                setSelected(null);
                setMany(these);
                return setManyMove({ from: p, dx: 0, dy: 0 });
              }
              setMany([]);
              setSelected(hit);
              // What sits inside a box or circle (its text, a doodle…) goes along.
              const own = shapes[hit];
              const ob = own.t === "rect" || own.t === "ellipse" ? shapeBox(own) : null;
              const riders = ob
                ? shapes.flatMap((sh, j) => {
                    if (j === hit || sh.t === "line") return [];
                    const b = shapeBox(sh);
                    return b.x0 >= ob.x0 - 2 && b.x1 <= ob.x1 + 2 && b.y0 >= ob.y0 - 2 && b.y1 <= ob.y1 + 2 ? [j] : [];
                  })
                : [];
              setMoving({ kind: "move", from: p, orig: own, live: own, riders });
            } else {
              setSelected(null);
              setMany([]);
              // Empty space: drag a box to select what it touches. To move
              // around the board: hold Space, or drag with the middle button.
              if (spaceDown.current || e.button === 1) setPanning({ sx: e.clientX, sy: e.clientY, vx: view.x, vy: view.y });
              else setMarquee({ a: p, b: p });
            }
            return;
          }
          if (tool === "text") {
            e.preventDefault();
            if (typingRef.current) return finishTyping();
            const k = svg.current!.getBoundingClientRect().width / vbW;
            // On an existing text: edit it. Elsewhere: a new one.
            const hit = shapes.findIndex((sh) => {
              if (sh.t !== "text") return false;
              const b = shapeBox(sh);
              return p[0] >= b.x0 - 6 && p[0] <= b.x1 + 6 && p[1] >= b.y0 - 6 && p[1] <= b.y1 + 6;
            });
            const old = hit >= 0 ? shapes[hit] : null;
            if (old && old.t === "text") setTyping({ x: old.a[0], y: old.a[1], value: old.s, c: old.c, edit: hit, k, fs: old.fs, mid: old.mid, id: old.id, b: old.b, i: old.i });
            else setTyping({ x: p[0], y: p[1] + 7, value: "", c: color, edit: null, k, fs: textStyle.fs, b: textStyle.b, i: textStyle.i });
            return;
          }
          (e.target as Element).setPointerCapture?.(e.pointerId);
          setDraft(tool === "pen" ? { t: "pen", c: color, p: [p] } : tool === "line" || tool === "arrow" ? { t: "line", c: color, a: p, b: p, ...(tool === "arrow" ? { arrow: "end" as const } : {}) } : { t: tool, c: color, a: p, b: p, ...(fill ? { f: fill } : {}) });
        }}
        onPointerMove={(e) => {
          if (panning) {
            const r = svg.current!.getBoundingClientRect();
            return setView(fitView({ z: view.z, x: panning.vx - ((e.clientX - panning.sx) / r.width) * vbW, y: panning.vy - ((e.clientY - panning.sy) / r.height) * vbH }));
          }
          if (manyResize) {
            const { box } = manyResize;
            const p = at(e);
            let kx = Math.max(0.1, (p[0] - 8 - box.x0) / Math.max(1, box.x1 - box.x0));
            let ky = Math.max(0.1, (p[1] - 8 - box.y0) / Math.max(1, box.y1 - box.y0));
            // Shift: keep the proportions.
            if (e.shiftKey) kx = ky = Math.max(kx, ky);
            return setManyResize({ box, kx, ky });
          }
          if (manyMove) {
            const p = at(e);
            const dx = p[0] - manyMove.from[0];
            const dy = p[1] - manyMove.from[1];
            const union = many.map((i) => shapeBox(moveShape(shapes[i], dx, dy, true), shapes)).reduce((u, b) => ({ x0: Math.min(u.x0, b.x0), y0: Math.min(u.y0, b.y0), x1: Math.max(u.x1, b.x1), y1: Math.max(u.y1, b.y1) }));
            const [sx, sy] = snapShift(union, many, e);
            return setManyMove({ ...manyMove, dx: dx + sx, dy: dy + sy });
          }
          if (marquee) return setMarquee({ ...marquee, b: at(e) });
          if (moving) {
            const p = at(e);
            const o = moving.orig;
            let live: Shape = o;
            if (moving.kind === "move") {
              const dx = p[0] - moving.from[0];
              const dy = p[1] - moving.from[1];
              const [sx, sy] = snapShift(shapeBox(moveShape(o, dx, dy), shapes), selected !== null ? [selected, ...(moving.riders ?? [])] : [], e);
              live = moveShape(o, dx + sx, dy + sy);
            }
            else if (moving.kind === "resize") {
              // Lines up with the neighbours while resizing too: same edge
              // or the same width / height (Ctrl: free).
              const others = snapOn && !(e.ctrlKey || e.metaKey) && o.t !== "line" ? shapes.flatMap((sh, i) => (i === selected || sh.t === "line" || sh.t === "text" ? [] : [shapeBox(sh, shapes)])) : [];
              if (others.length) {
                const r = snapResize(shapeBox(o), p, others, 8 / view.z);
                setGuides(r.guides.x.length || r.guides.y.length ? r.guides : null);
                live = resizeShape(o, r.to);
              } else live = resizeShape(o, p);
            }
            else if (o.t === "line" && moving.kind === "bend") live = { ...o, bend: bendFor(o, shapes, p) };
            else if (o.t === "line") {
              const { fa, fb, ...free } = o;
              live = moving.kind === "endA" ? { ...free, ...(fb ? { fb } : {}), a: p } : { ...free, ...(fa ? { fa } : {}), b: p };
            }
            if (moving.kind === "endA" || moving.kind === "endB") setSnap(attachTarget(shapes, p) >= 0 ? attachTarget(shapes, p) : null);
            return setMoving({ ...moving, live });
          }
          if (!draft) return;
          const p = at(e);
          if (draft.t === "line") setSnap(attachTarget(shapes, p) >= 0 ? attachTarget(shapes, p) : null);
          setDraft(draft.t === "pen" ? { ...draft, p: [...draft.p, p] } : draft.t === "text" ? draft : { ...draft, b: p });
        }}
        onPointerUp={(e) => {
          setSnap(null);
          setGuides(null);
          // A clean click (the pointer didn't travel) can be the first half of a double-click.
          lastDown.current.clean = Math.hypot(e.clientX - lastDown.current.x, e.clientY - lastDown.current.y) < 4;
          if (panning) return setPanning(null);
          if (manyResize) {
            const { box, kx, ky } = manyResize;
            if (kx !== 1 || ky !== 1) commit(shapes.map((sh, i) => (many.includes(i) ? scaleShape(sh, [box.x0, box.y0], kx, ky) : sh)));
            return setManyResize(null);
          }
          if (manyMove) {
            if (manyMove.dx || manyMove.dy) commit(shapes.map((sh, i) => (many.includes(i) ? moveShape(sh, manyMove.dx, manyMove.dy, true) : sh)));
            return setManyMove(null);
          }
          if (marquee) {
            const x0 = Math.min(marquee.a[0], marquee.b[0]), x1 = Math.max(marquee.a[0], marquee.b[0]);
            const y0 = Math.min(marquee.a[1], marquee.b[1]), y1 = Math.max(marquee.a[1], marquee.b[1]);
            // Everything the box touches, with the rest of its group.
            const tiny = x1 - x0 < 4 && y1 - y0 < 4;
            const touched = tiny
              ? []
              : shapes.flatMap((sh, i) => {
                  const b = shapeBox(sh, shapes);
                  return b.x1 >= x0 && b.x0 <= x1 && b.y1 >= y0 && b.y0 <= y1 ? [i] : [];
                });
            const inside = [...new Set(touched.flatMap((i) => (shapes[i].g ? shapes.flatMap((sh, j) => (sh.g === shapes[i].g ? [j] : [])) : [i])))];
            const next = [...new Set([...many, ...(selected !== null ? [selected] : []), ...inside])];
            setSelected(next.length === 1 ? next[0] : null);
            setMany(next.length > 1 ? next : []);
            return setMarquee(null);
          }
          if (moving && selected !== null) {
            let list = shapes;
            let live = moving.live;
            if (live.t === "line" && (moving.kind === "endA" || moving.kind === "endB")) {
              const end = moving.kind === "endA" ? "a" : "b";
              const r = stick(list, live, end, live[end]);
              list = r.list;
              live = r.line;
            }
            if (live !== moving.orig) commit(list.map((sh, i) => (i === selected ? live : moving.riders?.includes(i) ? rider(sh) : sh)));
            setMoving(null);
            return;
          }
          if (draft && !tooSmall(draft)) {
            if (draft.t === "line") {
              let r = stick(shapes, draft, "a", draft.a);
              r = stick(r.list, r.line, "b", draft.b);
              if (!tooSmall(r.line) || r.line.fa || r.line.fb) commit([...r.list, r.line]);
            } else commit([...shapes, draft]);
          }
          setDraft(null);
        }}
        dangerouslySetInnerHTML={{ __html: all.map((sh) => shapeSvg(sh, all, true)).join("") }}
      />
      {snapBox && (
        <span
          className="pointer-events-none absolute rounded-md bg-[#2383e2]/10 ring-2 ring-[#2383e2]"
          style={{ left: px(snapBox.x0 - 6), top: py(snapBox.y0 - 6), width: sw(snapBox.x1 - snapBox.x0 + 12), height: sh(snapBox.y1 - snapBox.y0 + 12) }}
        />
      )}
      {guides && (
        <>
          {guides.x.map((x) => (
            <span key={`gx${x}`} className="pointer-events-none absolute top-0 bottom-0 w-px bg-[#e255a1]" style={{ left: px(x) }} />
          ))}
          {guides.y.map((y) => (
            <span key={`gy${y}`} className="pointer-events-none absolute right-0 left-0 h-px bg-[#e255a1]" style={{ top: py(y) }} />
          ))}
        </>
      )}
      {marquee && (
        <span
          className="pointer-events-none absolute rounded-sm border border-[#2383e2] bg-[#2383e2]/10"
          style={{ left: px(Math.min(marquee.a[0], marquee.b[0])), top: py(Math.min(marquee.a[1], marquee.b[1])), width: sw(Math.abs(marquee.b[0] - marquee.a[0])), height: sh(Math.abs(marquee.b[1] - marquee.a[1])) }}
        />
      )}
      {manyBox && (
        <>
          <span
            className={`pointer-events-none absolute rounded-md border-[1.5px] border-[#2383e2] ${grouped ? "" : "border-dashed"}`}
            style={{ left: px(manyBox.x0 - 8), top: py(manyBox.y0 - 8), width: sw(manyBox.x1 - manyBox.x0 + 16), height: sh(manyBox.y1 - manyBox.y0 + 16) }}
          />
          {/* Drag this corner to resize everything selected (Shift: same proportions). */}
          <span className="pointer-events-none absolute size-3 -translate-x-1/2 -translate-y-1/2 rounded-sm border-2 border-[#2383e2] bg-white" style={{ left: px(manyBox.x1 + 8), top: py(manyBox.y1 + 8) }} />
          {!manyMove && !manyResize && (
            <span className="absolute flex -translate-x-1/2 items-center gap-0.5 rounded-full border border-border-subtle bg-white p-0.5 text-xs shadow-sm" style={{ left: px((manyBox.x0 + manyBox.x1) / 2), top: `calc(${py(manyBox.y0 - 8)} - 36px)` }}>
              <button
                type="button"
                onClick={() => {
                  const g = grouped ? undefined : newShapeId();
                  commit(
                    shapes.map((sh, i) => {
                      if (!many.includes(i)) return sh;
                      const { g: _old, ...rest } = sh;
                      void _old;
                      return (g ? { ...rest, g } : rest) as Shape;
                    }),
                  );
                }}
                className="flex items-center gap-1 rounded-full px-2.5 py-1 font-medium text-ink hover:bg-chip"
              >
                {grouped ? S("M4 4h7v7H4z|M13 13h7v7h-7z") : S("M3 3h18v18H3z|M7 7h4v4H7z|M13 13h4v4h-4z")}
                {grouped ? t("Desagrupar") : t("Agrupar")}
              </button>
              <button
                type="button"
                title={t("Duplicar")}
                aria-label={t("Duplicar")}
                onClick={() => {
                  const copies = duplicateShapes(shapes, many);
                  commit([...shapes, ...copies]);
                  setMany(copies.map((_, k) => shapes.length + k));
                }}
                className="grid size-7 place-items-center rounded-full text-ink-muted hover:text-ink"
              >
                {S("M8 8h12v12H8z|M4 16V4h12")}
              </button>
              <button
                type="button"
                title={t("Eliminar")}
                aria-label={t("Eliminar")}
                onClick={() => {
                  commit(removeShapes(shapes, many));
                  setMany([]);
                }}
                className="grid size-7 place-items-center rounded-full text-ink-muted hover:text-red-600"
              >
                {S("M4 7h16|M10 11v6|M14 11v6|M6 7l1 13h10l1-13|M9 7V4h6v3")}
              </button>
            </span>
          )}
        </>
      )}
      {box && !draft && (
        <>
          <span
            className={`pointer-events-none absolute rounded-sm border-[1.5px] border-dashed border-[#2383e2] ${sel?.t === "line" ? "hidden" : ""}`}
            style={{ left: px(box.x0 - 6), top: py(box.y0 - 6), width: sw(box.x1 - box.x0 + 12), height: sh(box.y1 - box.y0 + 12) }}
          />
          {geo && middle && (
            <>
              {[geo.A, geo.B].map((q, i) => (
                <span key={i} className="pointer-events-none absolute size-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-[#2383e2] bg-white" style={{ left: px(q[0]), top: py(q[1]) }} />
              ))}
              <span className="pointer-events-none absolute size-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white bg-[#2383e2] shadow" style={{ left: px(middle[0]), top: py(middle[1]) }} title={t("Arrastra para curvar")} />
            </>
          )}
          {sel?.t !== "text" && sel?.t !== "line" && <span className="pointer-events-none absolute size-3 -translate-x-1/2 -translate-y-1/2 rounded-sm border-2 border-[#2383e2] bg-white" style={{ left: px(box.x1), top: py(box.y1) }} />}
          {!moving && (
            <span className="absolute flex -translate-x-1/2 items-center gap-0.5 rounded-full border border-border-subtle bg-white p-0.5 shadow-sm" style={{ left: px((box.x0 + box.x1) / 2), top: `calc(${py(box.y0 - 6)} - 36px)` }}>
              {sel?.t === "line" &&
                ([
                  [undefined, t("Sin flecha"), "M4 12h16"],
                  ["end", t("Flecha al final"), "M4 12h15|M14 7l5 5-5 5"],
                  ["both", t("Flecha en los dos lados"), "M5 12h14|M10 7l-5 5 5 5|M14 7l5 5-5 5"],
                ] as [Arrow | undefined, string, string][]).map(([a, label, d]) => (
                  <button
                    key={label}
                    type="button"
                    title={label}
                    aria-label={label}
                    aria-pressed={sel.arrow === a}
                    onClick={() => {
                      const { arrow: _x, ...rest } = sel;
                      void _x;
                      commit(shapes.map((sh, i) => (i === selected ? { ...rest, ...(a ? { arrow: a } : {}) } : sh)));
                    }}
                    className={`grid size-7 place-items-center rounded-full ${sel.arrow === a ? "bg-chip text-ink" : "text-ink-muted hover:text-ink"}`}
                  >
                    {S(d)}
                  </button>
                ))}
            {sel?.t === "text" && selected !== null && (
              <>
                <TextMenu fs={sel.fs ?? 20} b={!!sel.b} i={!!sel.i} onFs={(v) => editText(selected, { fs: v })} onB={() => editText(selected, { b: !sel.b })} onI={() => editText(selected, { i: !sel.i })} />
                <span className="mx-0.5 h-4 w-px bg-border-subtle" />
              </>
            )}
            <button
              type="button"
              title={t("Eliminar")}
              aria-label={t("Eliminar")}
              onClick={() => {
                commit(removeShapes(shapes, [selected!]));
                setSelected(null);
              }}
              className="grid size-7 place-items-center rounded-full text-ink-muted hover:text-red-600"
            >
              {S("M4 7h16|M10 11v6|M14 11v6|M6 7l1 13h10l1-13|M9 7V4h6v3")}
            </button>
            </span>
          )}
        </>
      )}
      {menu && (() => {
        const picked = pickedNow();
        const item = "flex w-full items-center gap-2.5 rounded-md px-2.5 py-1.5 text-left text-[13px] text-ink hover:bg-chip disabled:opacity-40";
        const close = (fn: () => void) => () => {
          fn();
          setMenu(null);
        };
        return (
          <>
            <button type="button" aria-label={t("Cerrar")} className="fixed inset-0 z-30 cursor-default" onClick={() => setMenu(null)} onContextMenu={(e) => { e.preventDefault(); setMenu(null); }} />
            <div role="menu" className="absolute z-40 w-48 rounded-xl border border-border-subtle bg-white p-1 shadow-lg" style={{ left: Math.max(4, Math.min(menu.x, (svg.current?.clientWidth ?? 400) - 196)), top: menu.y + 200 > (svg.current?.clientHeight ?? 400) ? Math.max(4, menu.y - 200) : menu.y }}>
              <button type="button" role="menuitem" className={item} disabled={!picked.length} onClick={close(() => copyShapes(picked))}>
                {S("M8 8h12v12H8z|M4 16V4h12")} <span className="flex-1">{t("Copiar")}</span><kbd className="text-[11px] text-ink-faint">Ctrl+C</kbd>
              </button>
              <button type="button" role="menuitem" className={item} disabled={!picked.length} onClick={close(() => cutShapes(picked))}>
                {S("M6 9a3 3 0 1 0 0-6 3 3 0 0 0 0 6z|M6 21a3 3 0 1 0 0-6 3 3 0 0 0 0 6z|M20 4 8.1 15.9|M14.5 14.5 20 20|M8.1 8.1 12 12")} <span className="flex-1">{t("Cortar")}</span><kbd className="text-[11px] text-ink-faint">Ctrl+X</kbd>
              </button>
              <button type="button" role="menuitem" className={item} disabled={!boardClipboard.length} onClick={close(() => pasteShapes(menu.p))}>
                {S("M9 4h6v3H9z|M7 5H5v16h14V5h-2")} <span className="flex-1">{t("Pegar")}</span><kbd className="text-[11px] text-ink-faint">Ctrl+V</kbd>
              </button>
              <button type="button" role="menuitem" className={item} disabled={!picked.length} onClick={close(() => pasteShapes(null, duplicateShapes(shapes, picked)))}>
                {S("M8 8h12v12H8z|M4 16V4h12|M14 11v6|M11 14h6")} <span className="flex-1">{t("Duplicar")}</span><kbd className="text-[11px] text-ink-faint">Ctrl+D</kbd>
              </button>
              <div className="my-1 h-px bg-border-subtle" />
              <button type="button" role="menuitem" className={`${item} text-red-600`} disabled={!picked.length} onClick={close(() => cutShapes(picked, false))}>
                {S("M4 7h16|M10 11v6|M14 11v6|M6 7l1 13h10l1-13|M9 7V4h6v3")} <span className="flex-1">{t("Eliminar")}</span><kbd className="text-[11px] text-ink-faint">Supr</kbd>
              </button>
            </div>
          </>
        );
      })()}
      {typing && (
        <input
          autoFocus
          value={typing.value}
          maxLength={120}
          placeholder={t("Escribe…")}
          onChange={(e) => setTyping({ ...typing, value: e.target.value })}
          onBlur={finishTyping}
          onKeyDown={(e) => {
            e.stopPropagation();
            if ((e.ctrlKey || e.metaKey) && (e.key.toLowerCase() === "b" || e.key.toLowerCase() === "i")) {
              e.preventDefault();
              setTyping({ ...typing, ...(e.key.toLowerCase() === "b" ? { b: !typing.b } : { i: !typing.i }) });
              return;
            }
            if (e.key === "Enter") finishTyping();
            if (e.key === "Escape") {
              typingRef.current = null;
              setTypingState(null);
            }
          }}
          className="absolute z-20 rounded-sm bg-transparent p-0 outline-2 outline-offset-4 outline-[#2383e2] outline-dashed placeholder:text-ink-faint/60"
          style={{
            left: px(typing.x),
            top: py(typing.y - (typing.fs ?? 20) * (typing.mid ? 0.6 : 0.82)),
            fontSize: (typing.fs ?? 20) * typing.k,
            transform: typing.mid ? "translateX(-50%)" : undefined,
            textAlign: typing.mid ? "center" : undefined,
            lineHeight: 1,
            fontFamily: "Inter, system-ui, sans-serif",
            fontWeight: typing.b ? 700 : undefined,
            fontStyle: typing.i ? "italic" : undefined,
            color: paintOf(typing.c),
            width: `${Math.max(4, typing.value.length + 2)}ch`,
            maxWidth: `calc(100% - ${px(typing.x)})`,
          }}
        />
      )}
      </div>
    </div>
  );
}

// A finished board keeps that in the page itself ("#done" on its address),
// so it opens showing only the drawing.
function ImageOrBoard({ node, updateAttributes }: NodeViewProps) {
  const src = String(node.attrs.src ?? "");
  const m = BOARD_SRC.exec(src);
  return (
    <NodeViewWrapper>
      {m ? (
        <Board id={m[1]} done={!!m[2]} setDone={(v) => {
            updateAttributes({ src: `/api/boards/${m[1]}${v ? "#done" : ""}` });
            // The page keeps it right away (after it has seen the change).
            window.setTimeout(() => window.dispatchEvent(new Event("page:save")), 150);
          }} />
      ) : (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt="" className="max-w-full rounded-md" />
      )}
    </NodeViewWrapper>
  );
}

// Images, where "/api/boards/<id>" ones are whiteboards you can draw on.
export const ImageWithBoards = Image.extend({
  addNodeView() {
    return ReactNodeViewRenderer(ImageOrBoard);
  },
});
