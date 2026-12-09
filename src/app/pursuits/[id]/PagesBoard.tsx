"use client";

import { NewPageMenu } from "./NewPageMenu";
import { Select } from "@/app/ui/Select";
import { ask } from "@/app/ui/PopupHost";
import { useT } from "@/app/LangProvider";
import Link from "next/link";
import { useEffect, useLayoutEffect, useRef, useState, useTransition } from "react";
import { addUnitToMap, createContentSection, deleteBrainDump, deleteContentSection, deleteNote, listClassroomFiles, movePage, renamePage, renameUnit, reorderPages, reorderUnits, setUnitClassroom } from "./actions";
import { useRouter } from "next/navigation";
import { CardsIcon, MapIcon } from "@/app/icons";
import { ImportSlides } from "./ImportSlides";
import { unitCode } from "@/lib/slides";

export type PageCard = {
  key: string;
  dumpId: string | null;
  noteId: string | null;
  href: string;
  title: string;
  preview: string;
  organized: boolean;
  files: number;
  flashcards: number;
  sectionId: string | null;
  date: string;
};
// offMap: taken off the map by hand (its column shows the map icon to add it back).
type Unit = { id: string; name: string; classroomUnit: string | null; offMap?: boolean };


// One column per unit, one card per page; drag a card to another column
// to move it. A page's organized version, files and flashcards live
// inside it (the card only shows that they exist).
export function PagesBoard({
  pursuitId,
  units,
  cards: initial,
  cardStats,
  classroomCourseId,
  groupLabel = "Unidad",
  view = "board",
  study = true,
}: {
  pursuitId: string;
  units: Unit[];
  cards: PageCard[];
  // Flashcards per unit id ("none" = No unit).
  cardStats: Record<string, { cards: number; due: number }>;
  classroomCourseId: string | null;
  // What groups are called in this folder ("Unidad", "Tema"…).
  groupLabel?: string;
  view?: "list" | "board";
  study?: boolean;
}) {
  const t = useT();
  const label = t(groupLabel);
  const none = t("Sin {0}", { 0: label.toLowerCase() });
  const asBoard = view === "board" && units.length > 0;
  const [cards, setCards] = useState(initial);
  // Units in the order shown; dragging a column's header moves it sideways.
  const unitKey = units.map((u) => u.id).join(",");
  const [unitOrder, setUnitOrder] = useState<{ key: string; ids: string[] }>({ key: unitKey, ids: units.map((u) => u.id) });
  const orderIds = unitOrder.key === unitKey || unitOrder.ids.length === units.length ? unitOrder.ids : units.map((u) => u.id);
  const sortedUnits = orderIds.map((id) => units.find((u) => u.id === id)).filter((u): u is Unit => !!u);
  const [draggingUnit, setDraggingUnit] = useState<string | null>(null);
  function placeUnit(target: string, after: boolean) {
    if (!draggingUnit || target === draggingUnit) return;
    const rest = orderIds.filter((id) => id !== draggingUnit);
    const i = rest.indexOf(target) + (after ? 1 : 0);
    const next = [...rest.slice(0, i), draggingUnit, ...rest.slice(i)];
    if (next.join(",") !== orderIds.join(",")) setUnitOrder({ key: unitKey, ids: next });
  }
  function dropUnit() {
    if (!draggingUnit) return;
    setDraggingUnit(null);
    const ids = orderIds;
    startTransition(async () => {
      await reorderUnits(pursuitId, ids);
      router.refresh();
    });
  }
  // The board scrolls sideways when there are many units: arrows show it.
  const strip = useRef<HTMLDivElement>(null);
  const [edges, setEdges] = useState({ left: false, right: false });
  const measureStrip = () => {
    const el = strip.current;
    if (!el) return;
    const next = { left: el.scrollLeft > 4, right: el.scrollLeft + el.clientWidth < el.scrollWidth - 4 };
    setEdges((e) => (e.left === next.left && e.right === next.right ? e : next));
  };
  useEffect(() => {
    measureStrip();
    const el = strip.current;
    if (!el) return;
    const ro = new ResizeObserver(measureStrip);
    ro.observe(el);
    return () => ro.disconnect();
  });
  const [dragging, setDragging] = useState<string | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const [newUnit, setNewUnit] = useState<string | null>(null);
  const [classroomUnits, setClassroomUnits] = useState<string[] | null>(null);
  const [renaming, setRenaming] = useState<{ card: PageCard; x: number; y: number } | null>(null);
  // Right-click a page: Rename / Delete.
  const [menu, setMenu] = useState<{ card: PageCard; x: number; y: number } | null>(null);
  const [, startTransition] = useTransition();
  const router = useRouter();

  const renameDone = useRef(false);
  function rename(card: PageCard, title: string) {
    setRenaming(null);
    if (renameDone.current) return;
    renameDone.current = true;
    const trimmed = title.trim();
    if (!trimmed || trimmed === card.title) return;
    setCards((cs) => cs.map((c) => (c.key === card.key ? { ...c, title: trimmed } : c)));
    startTransition(async () => {
      await renamePage(pursuitId, { dumpId: card.dumpId, noteId: card.noteId }, trimmed);
      router.refresh();
    });
  }

  async function remove(card: PageCard) {
    if (!(await ask.confirm(t("¿Eliminar esta página? No se puede deshacer."), { danger: true }))) return;
    setCards((cs) => cs.filter((c) => c.key !== card.key));
    startTransition(async () => {
      if (card.dumpId) await deleteBrainDump(pursuitId, card.dumpId);
      else if (card.noteId) await deleteNote(pursuitId, card.noteId);
      router.refresh();
    });
  }

  const columns: (Unit | { id: null; name: string; classroomUnit: null; offMap?: undefined })[] = [
    ...sortedUnits,
    { id: null, name: none, classroomUnit: null },
  ];

  // While dragging, the card moves into place live (before or after the one
  // under the pointer, or to the end of a unit) and the others slide aside;
  // letting go saves that unit's order.
  function place(key: string, sectionId: string | null, target: string | null, after: boolean) {
    setCards((cs) => {
      const moving = cs.find((c) => c.key === key);
      if (!moving || target === key) return cs;
      const rest = cs.filter((c) => c.key !== key);
      let i = target ? rest.findIndex((c) => c.key === target) + (after ? 1 : 0) : -1;
      if (i < 0) {
        // End of the unit: just after its last card (or at the end).
        const last = rest.map((c) => c.sectionId).lastIndexOf(sectionId);
        i = last < 0 ? rest.length : last + 1;
      }
      const next = [...rest.slice(0, i), { ...moving, sectionId }, ...rest.slice(i)];
      const same = next.every((c, j) => c.key === cs[j].key && c.sectionId === cs[j].sectionId);
      return same ? cs : next;
    });
  }
  function drop(sectionId: string | null) {
    setDragging(null);
    setOver(null);
    const items = cards.filter((c) => c.sectionId === sectionId);
    startTransition(() => reorderPages(pursuitId, sectionId, items.map((c) => ({ dumpId: c.dumpId, noteId: c.noteId }))));
  }

  // Smooth moves: each card glides from where it was to where it is now.
  const nodes = useRef(new Map<string, HTMLElement>());
  const prevBoxes = useRef(new Map<string, DOMRect>());
  useLayoutEffect(() => {
    const next = new Map<string, DOMRect>();
    nodes.current.forEach((el, key) => {
      const r = el.getBoundingClientRect();
      next.set(key, r);
      const p = prevBoxes.current.get(key);
      if (!p) return;
      const dx = p.left - r.left;
      const dy = p.top - r.top;
      if (Math.abs(dx) + Math.abs(dy) > 1 && Math.abs(dy) < 2000) {
        el.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: "none" }], { duration: 220, easing: "cubic-bezier(.2,.8,.2,1)" });
      }
    });
    prevBoxes.current = next;
  }, [cards]);

  async function loadClassroomUnits() {
    if (!classroomCourseId || classroomUnits) return;
    const r = await listClassroomFiles(classroomCourseId);
    const codes = new Set((r.files ?? []).map((f) => unitCode(f.title)).filter((c): c is string => !!c));
    setClassroomUnits([...codes].sort((a, b) => Number(a.slice(2)) - Number(b.slice(2))));
  }

  return (
    <div className="flex flex-col gap-4">
      {menu && (
        <div className="fixed inset-0 z-50" onMouseDown={(e) => e.target === e.currentTarget && setMenu(null)} onContextMenu={(e) => { e.preventDefault(); setMenu(null); }}>
          <div role="menu" className="absolute flex w-44 flex-col rounded-lg bg-white p-1 text-sm shadow-[0_0_0_1px_rgba(15,15,15,.05),0_10px_26px_rgba(15,15,15,.16)]" style={{ left: menu.x, top: menu.y }}>
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                renameDone.current = false;
                setRenaming({ card: menu.card, x: menu.x, y: menu.y });
                setMenu(null);
              }}
              className="rounded-md px-2.5 py-1.5 text-left hover:bg-chip"
            >
              {t("Renombrar")}
            </button>
            <button type="button" role="menuitem" onClick={() => { setMenu(null); void remove(menu.card); }} className="rounded-md px-2.5 py-1.5 text-left text-red-600 hover:bg-chip">
              {t("Eliminar")}
            </button>
            {menu.card.dumpId && (
              <>
                <div className="mx-1.5 my-1 h-px bg-border-subtle" />
                <Link role="menuitem" href={`/review?page=${menu.card.dumpId}`} onClick={() => setMenu(null)} className="flex items-center gap-2 rounded-md px-2.5 py-1.5 text-left hover:bg-chip">
                  <CardsIcon size={15} />
                  {t("Quiz")}
                </Link>
                <Link role="menuitem" href={`/pursuits/${pursuitId}/dump/${menu.card.dumpId}/test`} onClick={() => setMenu(null)} className="flex items-center gap-2 rounded-md px-2.5 py-1.5 text-left hover:bg-chip">
                  <TestIcon />
                  {t("Test")}
                </Link>
              </>
            )}
          </div>
        </div>
      )}
      {renaming && (
        <div className="fixed inset-0 z-50" onMouseDown={(e) => e.target === e.currentTarget && setRenaming(null)}>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              rename(renaming.card, new FormData(e.currentTarget).get("title") as string);
            }}
            className="absolute w-[min(26rem,calc(100vw-1.5rem))] rounded-lg bg-white p-2 shadow-[0_0_0_1px_rgba(15,15,15,.05),0_10px_26px_rgba(15,15,15,.16)]"
            style={{ left: renaming.x, top: renaming.y }}
          >
            {/* A box that grows with the title, so all of it is visible. */}
            <textarea
              name="title"
              autoFocus
              rows={Math.min(5, Math.max(1, Math.ceil(renaming.card.title.length / 38)))}
              defaultValue={renaming.card.title}
              onFocus={(e) => e.currentTarget.select()}
              onInput={(e) => {
                const el = e.currentTarget;
                el.style.height = "auto";
                el.style.height = `${el.scrollHeight}px`;
              }}
              onKeyDown={(e) => {
                if (e.key === "Escape") setRenaming(null);
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  e.currentTarget.form?.requestSubmit();
                }
              }}
              onBlur={(e) => rename(renaming.card, e.currentTarget.value)}
              aria-label={t("Título de la página")}
              className="block w-full resize-none rounded-md border border-border-subtle px-2 py-1.5 text-sm leading-snug outline-none focus:border-ink/30"
            />
          </form>
        </div>
      )}
      {!asBoard && <div className="flex flex-wrap items-center gap-2">
        <Link href={`/pursuits/${pursuitId}/dump/new`} className="rounded-md bg-ink px-3 py-1.5 text-sm font-medium text-white">
          {t("+ Página")}
        </Link>
        <ImportSlides pursuitId={pursuitId} sectionId={null} />
        {units.length === 0 ? null : newUnit === null ? (
          <button type="button" onClick={() => setNewUnit("")} className="rounded-md px-3 py-1.5 text-sm text-ink-muted hover:bg-chip">
            + {label}
          </button>
        ) : (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const name = newUnit.trim();
              setNewUnit(null);
              if (name) startTransition(() => createContentSection(pursuitId, name));
            }}
          >
            <input
              autoFocus
              value={newUnit}
              onChange={(e) => setNewUnit(e.target.value)}
              onBlur={() => !newUnit.trim() && setNewUnit(null)}
              placeholder={t("Nombre ({0})", { 0: label })}
              aria-label={t("Nombre ({0})", { 0: label })}
              className="rounded-md border border-border-subtle bg-white px-3 py-1.5 text-sm"
            />
          </form>
        )}
      </div>}

      {!asBoard && <PagesList cards={cards} units={units} none={none} grouped={units.length > 0} onMove={(card, sectionId) => {
        setCards((cs) => cs.map((c) => (c.key === card.key ? { ...c, sectionId } : c)));
        startTransition(() => movePage(pursuitId, { dumpId: card.dumpId, noteId: card.noteId }, sectionId));
      }} />}
      {asBoard && <div className="relative">
      {edges.left && (
        <button type="button" aria-label={t("Anterior")} onClick={() => strip.current?.scrollBy({ left: -440, behavior: "smooth" })} className="absolute top-1/2 -left-4 z-10 grid size-9 -translate-y-1/2 place-items-center rounded-full bg-white text-lg font-bold text-ink shadow-[0_0_0_1px_rgba(15,15,15,.08),0_4px_12px_rgba(15,15,15,.15)] hover:bg-hover">‹</button>
      )}
      {edges.right && (
        <button type="button" aria-label={t("Siguiente")} onClick={() => strip.current?.scrollBy({ left: 440, behavior: "smooth" })} className="absolute top-1/2 -right-4 z-10 grid size-9 -translate-y-1/2 place-items-center rounded-full bg-white text-lg font-bold text-ink shadow-[0_0_0_1px_rgba(15,15,15,.08),0_4px_12px_rgba(15,15,15,.15)] hover:bg-hover">›</button>
      )}
      <div ref={strip} onScroll={measureStrip} className="-mx-1 flex gap-3 overflow-x-auto px-1 pt-1 pb-3 [scrollbar-width:thin] [&>section]:min-w-[210px] [&>section]:flex-1 [&>section]:basis-0">
        {columns.map((col) => {
          const colKey = col.id ?? "none";
          const items = cards.filter((c) => c.sectionId === col.id);
          if (col.id === null && items.length === 0 && units.length > 0) return null;
          return (
            <section
              key={colKey}
              aria-label={col.name}
              onDragOver={(e) => {
                if (draggingUnit) {
                  if (!col.id) return;
                  e.preventDefault();
                  const r = e.currentTarget.getBoundingClientRect();
                  placeUnit(col.id, e.clientX > r.left + r.width / 2);
                  return;
                }
                if (!dragging) return;
                e.preventDefault();
                setOver(colKey);
                // Over the unit but not a card: to its end, if it came from elsewhere.
                if (cards.find((c) => c.key === dragging)?.sectionId !== col.id) place(dragging, col.id, null, true);
              }}
              onDragLeave={() => setOver((o) => (o === colKey ? null : o))}
              onDrop={(e) => {
                e.preventDefault();
                if (draggingUnit) return dropUnit();
                drop(col.id);
              }}
              className={`group/col flex min-h-56 flex-col gap-2 rounded-lg p-2.5 transition-colors ${
                over === colKey ? "bg-accent-soft ring-2 ring-accent" : "bg-sidebar"
              } ${draggingUnit === col.id ? "opacity-50 ring-2 ring-accent" : ""}`}
            >
              <header
                className={`flex min-h-7 items-center gap-1.5 px-1 py-0.5 ${col.id ? "cursor-grab active:cursor-grabbing" : ""}`}
                draggable={!!col.id}
                title={col.id ? t("Arrastra para cambiar el orden") : undefined}
                onDragStart={(e) => {
                  if (!col.id) return;
                  e.stopPropagation();
                  e.dataTransfer.effectAllowed = "move";
                  e.dataTransfer.setData("text/plain", col.name);
                  setDraggingUnit(col.id);
                }}
                onDragEnd={() => dropUnit()}
              >
                {/* ⋮⋮ the unit can be dragged sideways (shown on hover). */}
                {col.id && (
                  <svg width="10" height="16" viewBox="0 0 10 16" aria-hidden className="-ml-1 shrink-0 text-ink-faint opacity-40 transition-opacity group-hover/col:opacity-100">
                    {[3, 8, 13].map((y) => [2.5, 7.5].map((x) => <circle key={`${x}${y}`} cx={x} cy={y} r="1.3" fill="currentColor" />))}
                  </svg>
                )}
                {col.id ? (
                  <UnitName pursuitId={pursuitId} id={col.id} name={col.name} />
                ) : (
                  <span className="min-w-0 flex-1 truncate text-sm font-semibold">{col.name}</span>
                )}
                {study && col.id && col.offMap && (
                  <button
                    type="button"
                    onClick={() => startTransition(async () => {
                      await addUnitToMap(pursuitId, col.id!);
                      router.refresh();
                    })}
                    title={t("Añadir {0} al mapa", { 0: col.name })}
                    aria-label={t("Añadir {0} al mapa", { 0: col.name })}
                    className="grid size-6 shrink-0 place-items-center rounded text-ink-faint hover:bg-white hover:text-ink"
                  >
                    <MapIcon size={15} />
                  </button>
                )}
                <ColumnMenu
                  name={col.name}
                  reviewHref={study && (cardStats[colKey]?.cards ?? 0) > 0 ? `/review?pursuit=${pursuitId}&unit=${colKey}` : null}
                  classroom={
                    col.id && classroomCourseId
                      ? {
                          value: col.classroomUnit ?? "",
                          options: classroomUnits ?? (col.classroomUnit ? [col.classroomUnit] : []),
                          load: loadClassroomUnits,
                          set: (v) => startTransition(() => setUnitClassroom(pursuitId, col.id!, v || null)),
                        }
                      : null
                  }
                  onDelete={col.id ? () => void ask.confirm(t("¿Eliminar \"{0}\"? Sus páginas pasan a {1}.", { 0: col.name, 1: none }), { danger: true }).then((ok) => ok && startTransition(() => deleteContentSection(pursuitId, col.id!))) : null}
                />
              </header>

              {items.map((c) => (
                <Link
                  key={c.key}
                  ref={(el) => {
                    if (el) nodes.current.set(c.key, el);
                    else nodes.current.delete(c.key);
                  }}
                  href={c.href}
                  draggable
                  onDragStart={(e) => {
                    e.dataTransfer.effectAllowed = "move";
                    setDragging(c.key);
                  }}
                  onDragEnd={() => {
                    // Let go outside a unit: keep where it was placed.
                    if (dragging) drop(cards.find((x) => x.key === dragging)?.sectionId ?? null);
                  }}
                  onDragOver={(e) => {
                    if (!dragging) return;
                    e.preventDefault();
                    e.stopPropagation();
                    setOver(colKey);
                    const r = e.currentTarget.getBoundingClientRect();
                    place(dragging, col.id, c.key, e.clientY > r.top + r.height / 2);
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    drop(col.id);
                  }}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    setMenu({ card: c, x: Math.max(8, Math.min(e.clientX, window.innerWidth - 420)), y: Math.max(8, Math.min(e.clientY, window.innerHeight - 160)) });
                  }}
                  className={`group/card flex flex-col gap-2 rounded-md bg-white py-2.5 pr-3 pl-1.5 shadow-[0_0_0_1px_rgba(15,15,15,.06),0_1px_2px_rgba(15,15,15,.06)] transition-shadow hover:shadow-[0_0_0_1px_rgba(15,15,15,.08),0_4px_10px_rgba(15,15,15,.08)] ${
                    dragging === c.key ? "opacity-40" : ""
                  }`}
                >
                  <span className="flex items-start gap-1">
                    {/* ⋮⋮ grab here (or anywhere on the card) to move it. */}
                    <svg width="14" height="18" viewBox="0 0 14 18" aria-hidden className="mt-px shrink-0 cursor-grab text-ink-faint opacity-0 transition-opacity group-hover/card:opacity-100">
                      {[4, 9, 14].map((y) => [4, 10].map((x) => <circle key={`${x}${y}`} cx={x} cy={y} r="1.4" fill="currentColor" />))}
                    </svg>
                    <span className="min-w-0 flex-1 text-sm leading-snug font-medium">{c.title}</span>
                    {c.organized && <Sparkles />}
                  </span>
                </Link>
              ))}

              <NewPageMenu pursuitId={pursuitId} sectionId={col.id ?? null} className="w-full rounded-md px-1.5 py-1 text-left text-sm text-ink-faint hover:bg-white/70 hover:text-ink" />
            </section>
          );
        })}
      </div>
      </div>}
    </div>
  );
}

// The same pages as rows: a link each, with its group and state. The
// group can be changed in place.
function PagesList({
  cards,
  units,
  none,
  grouped,
  onMove,
}: {
  cards: PageCard[];
  units: Unit[];
  none: string;
  grouped: boolean;
  onMove: (card: PageCard, sectionId: string | null) => void;
}) {
  const t = useT();
  if (cards.length === 0) return <p className="py-6 text-sm text-ink-faint">{t("Aún no hay páginas.")}</p>;
  return (
    <ul className="flex flex-col">
      {cards.map((c) => (
        <li key={c.key} className="flex items-center gap-3 border-b border-[#f1f1ef] px-1 py-2 text-sm hover:bg-[#fbfbfa]">
          <span aria-hidden>📄</span>
          <Link href={c.href} className="min-w-0 flex-1 truncate font-medium hover:underline">
            {c.title}
          </Link>
          {grouped && (
            <Select
              value={c.sectionId ?? ""}
              onChange={(v) => onMove(c, v || null)}
              ariaLabel={t("Grupo")}
              options={[{ value: "", label: none }, ...units.map((u) => ({ value: u.id, label: u.name }))]}
              className="max-w-40 rounded bg-[#e7f3f8] px-1.5 py-0.5 text-xs text-[#337ea9]"
            />
          )}
          <span className="w-4">{c.organized && <Sparkles />}</span>
          <span className="w-14 text-right text-xs text-ink-faint">{c.date}</span>
        </li>
      ))}
    </ul>
  );
}

// Click the unit's name to rename it (Enter saves, Esc cancels).
function UnitName({ pursuitId, id, name }: { pursuitId: string; id: string; name: string }) {
  const t = useT();
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(name);
  const [error, setError] = useState<string | null>(null);
  const [, startTransition] = useTransition();

  function save() {
    const next = value.trim();
    setEditing(false);
    if (!next || next === name) return setValue(name);
    startTransition(async () => {
      const r = await renameUnit(pursuitId, id, next);
      if (r.error) {
        setError(r.error);
        setValue(name);
      } else setError(null);
    });
  }

  if (editing) {
    return (
      <input
        autoFocus
        value={value}
        onChange={(e) => setValue(e.target.value)}
        onBlur={save}
        onKeyDown={(e) => {
          if (e.key === "Enter") save();
          if (e.key === "Escape") {
            setValue(name);
            setEditing(false);
          }
        }}
        aria-label={t("Nombre de la unidad")}
        className="min-w-0 flex-1 rounded-lg bg-white px-2 py-0.5 text-sm font-extrabold"
      />
    );
  }
  return (
    <button
      type="button"
      onClick={() => setEditing(true)}
      title={error ?? t("Renombrar")}
      className={`min-w-0 flex-1 truncate rounded-lg px-1 text-left text-sm font-extrabold hover:bg-white/60 ${error ? "text-red-600" : ""}`}
    >
      {value}
    </button>
  );
}

// Organized pages get these little stars; the rest, nothing.
function Sparkles() {
  const t = useT();
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" className="mt-0.5 shrink-0 text-[#c99a2e]" role="img" aria-label={t("Organizada")}>
      <title>{t("Organizada")}</title>
      <path d="M10 3.5 11.8 8l4.7 1.8-4.7 1.8L10 16l-1.8-4.4L3.5 9.8 8.2 8z" />
      <path d="M17.5 14l.9 2.1 2.1.9-2.1.9-.9 2.1-.9-2.1-2.1-.9 2.1-.9z" />
    </svg>
  );
}

// A column's ⋯: review this unit, its Classroom unit (for the slides
// picker), delete. Nothing else in the header.
function ColumnMenu({
  name,
  reviewHref,
  classroom,
  onDelete,
}: {
  name: string;
  reviewHref: string | null;
  classroom: { value: string; options: string[]; load: () => void; set: (v: string) => void } | null;
  onDelete: (() => void) | null;
}) {
  const t = useT();
  const [open, setOpen] = useState(false);
  if (!reviewHref && !classroom && !onDelete) return null;
  return (
    <span className="relative">
      <button type="button" onClick={() => setOpen((o) => !o)} aria-label={t("Opciones de {0}", { 0: name })} title={t("Opciones")} className="rounded px-1.5 text-ink-faint hover:bg-white hover:text-ink">
        ⋯
      </button>
      {open && (
        <>
          <button type="button" aria-label={t("Cerrar")} className="fixed inset-0 z-10 cursor-default" onClick={() => setOpen(false)} />
          <div className="absolute top-full right-0 z-20 mt-1 flex w-56 flex-col rounded-lg bg-white p-1 text-sm shadow-[0_0_0_1px_rgba(15,15,15,.05),0_10px_26px_rgba(15,15,15,.16)]">
            {reviewHref && (
              <Link href={reviewHref} className="rounded-md px-2.5 py-1.5 hover:bg-chip">
                {t("▶ Repasar esta unidad")}
              </Link>
            )}
            {classroom && (
              <label className="flex items-center justify-between gap-2 rounded-md px-2.5 py-1.5 hover:bg-chip">
                <span>{t("Diapositivas de")}</span>
                <Select
                  value={classroom.value}
                  onOpen={classroom.load}
                  onChange={classroom.set}
                  ariaLabel={t("Diapositivas de")}
                  options={[{ value: "", label: t("Classroom…") }, ...classroom.options.map((u) => ({ value: u, label: u }))]}
                  className="max-w-40 rounded bg-chip px-1.5 py-0.5 text-xs"
                />
              </label>
            )}
            {onDelete && (
              <button type="button" onClick={() => { setOpen(false); onDelete(); }} className="rounded-md px-2.5 py-1.5 text-left text-red-600 hover:bg-chip">
                {t("Eliminar")}
              </button>
            )}
          </div>
        </>
      )}
    </span>
  );
}

// "+" next to List / Board: a new unit (or theme…), named in place.
export function NewUnitButton({ pursuitId, label }: { pursuitId: string; label: string }) {
  const t = useT();
  const [name, setName] = useState<string | null>(null);
  const [, start] = useTransition();
  return name === null ? (
    <button type="button" onClick={() => setName("")} title={`+ ${t(label)}`} aria-label={`+ ${t(label)}`} className="grid size-6 place-items-center rounded-md text-ink-faint hover:bg-chip hover:text-ink">
      +
    </button>
  ) : (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const n = name.trim();
        setName(null);
        if (n) start(() => createContentSection(pursuitId, n));
      }}
    >
      <input
        autoFocus
        value={name}
        onChange={(e) => setName(e.target.value)}
        onBlur={() => !name.trim() && setName(null)}
        onKeyDown={(e) => e.key === "Escape" && setName(null)}
        placeholder={t("Nombre ({0})", { 0: t(label) })}
        aria-label={t("Nombre ({0})", { 0: t(label) })}
        className="w-40 rounded-md border border-border-subtle bg-white px-2 py-0.5 text-xs"
      />
    </form>
  );
}

// A sheet with ticks: the Test (every concept of the page, on the map).
const TestIcon = () => (
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d="M6 3h9l4 4v14H6Z" />
    <path d="m9 11 1.5 1.5L13 10M9 16.5l1.5 1.5L13 15.5" />
  </svg>
);
