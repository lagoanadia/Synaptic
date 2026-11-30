"use client";

import Link, { useLinkStatus } from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useT } from "@/app/LangProvider";
import { ask } from "@/app/ui/PopupHost";
import { removeUnitBubble } from "@/app/pursuits/[id]/actions";
import { FOLDER_COVERS, type FolderCover } from "@/lib/covers";
import { TopicPicker } from "./TopicPicker";

// pages: the unit's pages, each with its own quiz ("Quiz de esta página").
export type MenuFolder = { id: string; title: string; cover: FolderCover; units: { id: string; name: string; pages?: { id: string; title: string }[] }[] };

// A short label for a unit's circle: "UD2", "Tema 3" → "T3", else its initials.
const short = (name: string) => {
  const n = name.trim();
  if (n.length <= 4) return n;
  const num = /\d+/.exec(n)?.[0];
  return num ? `${n[0].toUpperCase()}${num}` : n.split(/\s+/).map((w) => w[0]).join("").slice(0, 3).toUpperCase();
};

// What to review, as a slim bar of circles on the right: a round button
// opens it; each folder is a circle in its colour; inside one, the folder
// sits on top (tap it to go back) and its units are circles below.
export function ReviewMenu({ folders, pursuitId, unitId }: { folders: MenuFolder[]; pursuitId: string | null; unitId: string | null }) {
  const t = useT();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [inside, setInside] = useState<string | null>(pursuitId);
  // Right-click a unit's circle: reset its exams (the AI reads the notes
  // again and you pick the topics) or delete the bubble.
  const [menu, setMenu] = useState<{ folderId: string; unit: { id: string; name: string; pages?: { id: string; title: string }[] }; x: number; y: number } | null>(null);
  const [picker, setPicker] = useState<{ pursuitId: string; unitId: string } | null>(null);
  useEffect(() => {
    if (!menu) return;
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setMenu(null);
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [menu]);
  async function deleteBubble(folderId: string, unit: { id: string; name: string }) {
    setMenu(null);
    if (!(await ask.confirm(t("¿Eliminar la burbuja {0}? Se borran sus exámenes y su mapa; podrás volver a añadirla desde su columna.", { 0: unit.name }), { danger: true, ok: t("Eliminar") }))) return;
    await removeUnitBubble(folderId, unit.id);
    if (unitId === unit.id) router.push(`/review?pursuit=${folderId}`);
    else router.refresh();
  }
  const folder = folders.find((f) => f.id === inside) ?? null;
  const color = (f: MenuFolder) => FOLDER_COVERS[f.cover] ?? "#8a8986";
  const dot = "relative grid size-9 shrink-0 place-items-center rounded-full text-[10px] font-bold text-white shadow-[inset_0_-2px_0_rgba(0,0,0,.18)] transition-transform hover:scale-110";
  const ring = (on: boolean) => (on ? "ring-2 ring-white ring-offset-2 ring-offset-[#1c1c1f]" : "");
  // Each circle drops in on its own, a beat after the one above it.
  let n = 0;
  const drop = () => ({ animationDelay: `${n++ * 35}ms` });

  return (
    <div className="flex flex-col items-end gap-2">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-label={t("Qué repasar")}
        title={t("Qué repasar")}
        className="grid size-9 place-items-center rounded-full bg-white text-ink shadow-lg hover:scale-105"
      >
        {folder && !open ? <span className="size-4 rounded-full" style={{ background: color(folder) }} /> : <span className="size-3 rounded-full bg-ink/80" />}
      </button>
      {open && (
        <nav
          key={folder?.id ?? "all"}
          aria-label={t("Qué repasar")}
          className="flex max-h-[75vh] w-[52px] flex-col items-center gap-2.5 overflow-y-auto px-1.5 py-1.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden [&>*]:animate-[dot-drop_.32s_cubic-bezier(.34,1.56,.64,1)_both]"
        >
          {folder ? (
            <>
              <button type="button" onClick={() => setInside(null)} title={`‹ ${folder.title}`} aria-label={t("Volver a las carpetas")} style={{ ...drop(), background: color(folder) }} className="flex h-6 w-10 shrink-0 items-center justify-center rounded-full text-[10px] font-bold text-white">
                ‹
              </button>
              <Link href={`/review?pursuit=${folder.id}`} title={t("Toda la asignatura")} aria-label={t("Toda la asignatura")} className={`${dot} ${ring(pursuitId === folder.id && !unitId)}`} style={{ ...drop(), background: color(folder) }}>
                ∗
                <Busy />
              </Link>
              {folder.units.map((u) => (
                <Link
                  key={u.id}
                  href={`/review?pursuit=${folder.id}&unit=${u.id}`}
                  title={u.name}
                  aria-label={u.name}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    const r = e.currentTarget.getBoundingClientRect();
                    setMenu({ folderId: folder.id, unit: u, x: Math.max(12, r.left - 12 - 100), y: Math.max(12, Math.min(r.top + r.height / 2 - 22, window.innerHeight - 64)) });
                  }} className={`${dot} bg-[#2383e2] ${ring(unitId === u.id)}`} style={drop()}>
                  {short(u.name)}
                  <Busy />
                </Link>
              ))}
            </>
          ) : (
            <>
              <Link href="/review" title={t("Todo")} aria-label={t("Todo")} className={`${dot} bg-white/15 ${ring(!pursuitId)}`} style={drop()}>
                ∗
                <Busy />
              </Link>
              {folders.map((f) => (
                <button key={f.id} type="button" onClick={() => setInside(f.id)} title={f.title} aria-label={f.title} className={`${dot} ${ring(pursuitId === f.id)}`} style={{ ...drop(), background: color(f) }}>
                  {f.title.slice(0, 2).toUpperCase()}
                </button>
              ))}
            </>
          )}
        </nav>
      )}
      {menu && (
        <>
          <button type="button" aria-label={t("Cerrar")} className="fixed inset-0 z-[70] cursor-default" onClick={() => setMenu(null)} onContextMenu={(e) => { e.preventDefault(); setMenu(null); }} />
          <div role="menu" aria-label={menu.unit.name} className="fixed z-[71] flex items-center gap-1 rounded-full border border-[#33333a] bg-[#232328] p-1 text-white shadow-[0_8px_22px_rgba(0,0,0,.5)]" style={{ left: menu.x, top: menu.y }}>
            <button
              type="button"
              role="menuitem"
              title={t("Reiniciar exámenes")}
              aria-label={t("Reiniciar exámenes")}
              onClick={() => { setPicker({ pursuitId: menu.folderId, unitId: menu.unit.id }); setMenu(null); }}
              className="grid size-10 place-items-center rounded-full hover:bg-[#33333b]"
            >
              <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                <path d="M4 12a8 8 0 1 0 2.6-5.9M4 4v4.5h4.5" />
              </svg>
            </button>
            <button
              type="button"
              role="menuitem"
              title={t("Eliminar burbuja")}
              aria-label={t("Eliminar burbuja")}
              onClick={() => void deleteBubble(menu.folderId, menu.unit)}
              className="grid size-10 place-items-center rounded-full text-[#ff7b72] hover:bg-[#33333b]"
            >
              <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                <path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" />
              </svg>
            </button>
          </div>
          {/* Its pages: a quiz on just one of them (today's topic). */}
          {menu.unit.pages && menu.unit.pages.length > 0 && (
            <div className="fixed z-[71] flex max-h-72 w-60 flex-col overflow-y-auto rounded-xl border border-[#33333a] bg-[#232328] p-1 text-sm text-white shadow-[0_8px_22px_rgba(0,0,0,.5)]" style={{ left: menu.x, top: menu.y + 52 }}>
              <span className="px-2.5 pt-1.5 pb-1 text-[11px] font-bold tracking-wide text-white/45 uppercase">{t("Quiz de una página")}</span>
              {menu.unit.pages.map((p) => (
                <Link key={p.id} href={`/pursuits/${menu.folderId}/dump/${p.id}/quiz`} onClick={() => setMenu(null)} className="truncate rounded-lg px-2.5 py-1.5 hover:bg-[#33333b]">
                  {p.title}
                </Link>
              ))}
            </div>
          )}
        </>
      )}
      {picker && (
        <TopicPicker
          scope={{ pursuitId: picker.pursuitId, unitId: picker.unitId }}
          kind="exams"
          replace
          tone="dark"
          onClose={() => setPicker(null)}
          onDone={() => router.refresh()}
        />
      )}
    </div>
  );
}

// The dot just tapped spins while its questions load, so the tap shows.
function Busy() {
  const { pending } = useLinkStatus();
  return pending ? <span aria-hidden className="pointer-events-none absolute -inset-1 animate-spin rounded-full border-2 border-white/25 border-t-white" /> : null;
}
