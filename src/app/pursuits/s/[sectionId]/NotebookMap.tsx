"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { useOpenTab } from "./tabs";
import { useT } from "@/app/LangProvider";
import { removeUnitFromMap, resetUnitExams, setUnitDone } from "@/app/pursuits/[id]/actions";
import { ask } from "@/app/ui/PopupHost";
import type { PathUnit, SubjectPath } from "@/lib/blockData";

const DONE = 0.999;

// One unit on the path: a ring of how much is learned, ✓ when all of it.
function Node({ pct, color, current, size = 48 }: { pct: number; color: string; current: boolean; size?: number }) {
  const s = size;
  const w = 5;
  const r = (s - w) / 2 - 1;
  const c = 2 * Math.PI * r;
  const full = pct >= DONE;
  return (
    <span className="relative block">
      <svg width={s} height={s} viewBox={`0 0 ${s} ${s}`} className="overflow-visible" aria-hidden>
        <circle cx={s / 2} cy={s / 2} r={r} fill={full ? color : "var(--background)"} stroke={full ? color : "var(--color-hover)"} strokeWidth={w} />
        {pct > 0 && !full && <circle cx={s / 2} cy={s / 2} r={r} fill="none" stroke={color} strokeWidth={w} strokeLinecap="round" strokeDasharray={`${c * pct} ${c}`} transform={`rotate(-90 ${s / 2} ${s / 2})`} />}
      </svg>
      {full && <span className="absolute inset-0 grid place-items-center text-[15px] font-bold text-white">✓</span>}
      {current && <span className="absolute -inset-[4px] rounded-full" style={{ boxShadow: `0 0 0 2px ${color}55` }} />}
    </span>
  );
}

// One subject's path of units: equal columns (up to 6 per row), each
// unit centred in its own; the line to the previous unit is drawn inside the
// cell, from ring to ring, so it can never leave the card. A new row starts
// without a line.
export function PathCard({ path: p, link = false }: { path: SubjectPath; link?: boolean }) {
  const t = useT();
  const router = useRouter();
  const [, start] = useTransition();
  const [busy, setBusy] = useState<string | null>(null);
  // "I already took the exam": tick a unit as complete, or take the tick off.
  const mark = (u: PathUnit, done: boolean) => {
    setBusy(u.id);
    start(async () => {
      await setUnitDone(p.id, u.id, done);
      router.refresh();
      setBusy(null);
    });
  };
  // Right-click a unit: tick it, reset its exams, or take it off the map.
  const [menu, setMenu] = useState<{ u: PathUnit; x: number; y: number } | null>(null);
  const run = (u: PathUnit, job: () => Promise<void>) => {
    setMenu(null);
    setBusy(u.id);
    start(async () => {
      await job();
      router.refresh();
      setBusy(null);
    });
  };
  useEffect(() => {
    if (!menu) return;
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setMenu(null);
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [menu]);
  const resetExams = async (u: PathUnit) => {
    setMenu(null);
    if (await ask.confirm(t("¿Reiniciar los exámenes de {0}? Todos sus conceptos vuelven a empezar.", { 0: u.label }), { danger: true, ok: t("Reiniciar") })) run(u, () => resetUnitExams(p.id, u.id));
  };
  const takeOff = async (u: PathUnit) => {
    setMenu(null);
    if (await ask.confirm(t("¿Quitar {0} del mapa? Se borran sus conceptos y su progreso; podrás volver a añadirla desde su columna.", { 0: u.label }), { danger: true, ok: t("Quitar") })) run(u, () => removeUnitFromMap(p.id, u.id));
  };
  // Only real units (UD1, UD2…) count and can be "now"; Entregas and
  // General show on the path but aren't units.
  const real = p.units.filter((u) => u.unit);
  const cur = p.units.findIndex((u) => u.unit && u.pct < DONE);
  const now = cur === -1 ? null : p.units[cur];
  const done = real.filter((u) => u.pct >= DONE).length;
  const cols = Math.min(p.units.length, 6);
  const size = cols > 4 ? 40 : 48;
  return (
    <div className="flex min-w-0 flex-col rounded-lg border border-border-subtle bg-white px-4 pt-4 pb-4">
      <div className="mb-4 flex items-center gap-2">
        {link ? (
          <Link href={`/pursuits/${p.id}`} className="truncate text-sm font-semibold text-ink hover:underline">
            {p.title}
          </Link>
        ) : (
          <span className="truncate text-sm font-semibold text-ink">{t("Unidades")}</span>
        )}
        <span className="ml-auto shrink-0 text-xs text-ink-faint">{t("{0}/{1} unidades", { 0: done, 1: real.length })}</span>
      </div>
      <div className="grid gap-y-4 pb-1" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>
        {p.units.map((u, i) => (
          <div
            key={u.id}
            className="group relative min-w-0"
            onContextMenu={u.canMark ? (e) => {
              e.preventDefault();
              setMenu({ u, x: Math.min(e.clientX, window.innerWidth - 230), y: Math.min(e.clientY, window.innerHeight - 150) });
            } : undefined}
          >
            {i % cols !== 0 && (
              <span
                aria-hidden
                className="absolute h-[3px] rounded-full"
                style={{ top: size / 2 - 1.5, left: `calc(-50% + ${size / 2 + 5}px)`, right: `calc(50% + ${size / 2 + 5}px)`, background: p.units[i - 1].pct >= DONE ? "var(--color-ink-faint)" : "var(--color-hover)" }}
              />
            )}
            <Link href={u.href} title={u.name} className="flex flex-col items-center gap-1 px-0.5 text-center text-[11px] leading-tight font-medium text-ink">
              <span className="mb-2"><Node pct={u.pct} color={p.color} current={i === cur} size={size} /></span>
              <span className="line-clamp-2 max-w-full break-words">{u.label}</span>
              <span className="text-[10px] font-medium text-ink-faint">{Math.round(u.pct * 100)}%</span>
            </Link>
            {/* Outside the link (a button can't sit inside one). Shows on hover
                or focus; always on touch screens, where there is no hover. */}
            {u.canMark && (u.marked || u.pct < DONE) && (
              <button
                type="button"
                disabled={busy === u.id}
                onClick={() => mark(u, !u.marked)}
                title={u.marked ? t("Quitar la marca") : t("Ya hice el examen de {0}: cuenta como completa", { 0: u.label })}
                className="mx-auto mt-1 block rounded-full border border-border-subtle px-2 py-0.5 text-[10px] font-medium text-ink-muted hover:bg-chip hover:text-ink focus-visible:opacity-100 disabled:opacity-50 md:opacity-0 md:group-hover:opacity-100"
              >
                {u.marked ? t("Quitar la marca") : t("Marcar completa")}
              </button>
            )}
          </div>
        ))}
      </div>
      {menu && (
        <>
          <button type="button" aria-label={t("Cerrar")} className="fixed inset-0 z-40 cursor-default" onClick={() => setMenu(null)} onContextMenu={(e) => { e.preventDefault(); setMenu(null); }} />
          <div role="menu" className="fixed z-50 flex w-56 flex-col rounded-lg bg-white p-1 text-sm shadow-[0_0_0_1px_rgba(15,15,15,.05),0_10px_26px_rgba(15,15,15,.16)]" style={{ left: menu.x, top: menu.y }}>
            <span className="px-2.5 pt-1 pb-0.5 text-[11px] font-semibold text-ink-faint">{menu.u.name}</span>
            {(menu.u.marked || menu.u.pct < DONE) && (
              <button type="button" role="menuitem" onClick={() => run(menu.u, () => setUnitDone(p.id, menu.u.id, !menu.u.marked))} className="rounded-md px-2.5 py-1.5 text-left hover:bg-chip">
                {menu.u.marked ? t("Quitar la marca") : t("Marcar completa")}
              </button>
            )}
            <button type="button" role="menuitem" onClick={() => void resetExams(menu.u)} className="rounded-md px-2.5 py-1.5 text-left hover:bg-chip">
              {t("Reiniciar exámenes")}
            </button>
            <button type="button" role="menuitem" onClick={() => void takeOff(menu.u)} className="rounded-md px-2.5 py-1.5 text-left text-red-600 hover:bg-chip">
              {t("Quitar del mapa")}
            </button>
          </div>
        </>
      )}
      <div className="mt-3 flex items-center justify-between border-t border-border-subtle pt-3.5 text-[13px]">
        {now ? (
          <>
            <span className="min-w-0 truncate text-ink-faint">
              {t("Ahora")}: <b className="text-ink">{now.name}</b>
            </span>
            <Link href={now.href} className="ml-3 shrink-0 rounded-md border border-border-subtle px-2.5 py-1 text-xs font-medium text-ink hover:bg-chip">
              {t("Aprender {0}", { 0: now.label })} →
            </Link>
          </>
        ) : (
          <span className="text-ink-faint">{t("Todo aprendido")} ✓</span>
        )}
      </div>
    </div>
  );
}

// The notebook's map: a path per subject (only the open section tab's).
export function NotebookMap({ paths, groupOf, groups, title }: { paths: SubjectPath[]; groupOf: Record<string, string | null>; groups: string[]; title: string }) {
  const tab = useOpenTab(groups);
  const shown = tab ? paths.filter((p) => groupOf[p.id] === tab) : paths;
  if (shown.length === 0) return null;
  return (
    <section className="flex flex-col gap-3">
      <h2 className="flex items-center gap-3 border-b border-border-subtle pb-2 text-sm font-semibold">{title}</h2>
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        {shown.map((p) => (
          <PathCard key={p.id} path={p} link />
        ))}
      </div>
    </section>
  );
}
