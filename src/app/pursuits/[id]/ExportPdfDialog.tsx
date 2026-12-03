"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useT } from "@/app/LangProvider";
import { XIcon } from "@/app/icons";
import { COLORS, COVER_STYLES, DEFAULT_STYLE, FONTS, coverHtml, printSheet, sheetCss, sheetHtml, type Cover, type CoverStyle, type FontKey, type SheetStyle } from "@/lib/exportSheet";

const KEY = "synaptic.exportStyle";
const FONT_NAME: Record<FontKey, string> = { inter: "Inter", lora: "Lora", mono: "Mono" };
const A4 = { w: 794, pad: 76 };

function loadStyle(): SheetStyle {
  try {
    // Only letter and colour are chosen; rounding and rows stay the default.
    const saved = JSON.parse(localStorage.getItem(KEY) ?? "{}");
    return { ...DEFAULT_STYLE, font: saved.font ?? DEFAULT_STYLE.font, color: saved.color ?? DEFAULT_STYLE.color };
  } catch {
    return DEFAULT_STYLE;
  }
}

// "Descargar PDF": an A4 preview of the page in Synaptic's look, with letter,
// colour, rounding and table stripes to choose. Export prints it as a PDF.
// info: what the cover fills itself with (subject, unit, your name, the
// folder's colour); all editable.
const COVER_KEY = "synaptic.exportCover";
type CoverPrefs = { on: boolean; style: CoverStyle; name: string; course: string; center: string; index: boolean };
const COVER_DEFAULT: CoverPrefs = { on: false, style: "minimal", name: "", course: "", center: "", index: true };

export function ExportPdfDialog({ title, content, onClose, info }: { title: string; content: string; onClose: () => void; info?: { subject: string; unit: string | null; author: string | null; tint: string } }) {
  const t = useT();
  const [st, setSt] = useState<SheetStyle>(DEFAULT_STYLE);
  const [cp, setCp] = useState<CoverPrefs>(() => {
    try {
      return { ...COVER_DEFAULT, name: info?.author ?? "", ...JSON.parse(localStorage.getItem(COVER_KEY) ?? "{}") };
    } catch {
      return { ...COVER_DEFAULT, name: info?.author ?? "" };
    }
  });
  const [coverTitle, setCoverTitle] = useState(title || "");
  const [subtitle, setSubtitle] = useState([info?.subject, info?.unit].filter(Boolean).join(" · "));
  const setC = (p: Partial<CoverPrefs>) =>
    setCp((c) => {
      const n = { ...c, ...p };
      try {
        localStorage.setItem(COVER_KEY, JSON.stringify(n));
      } catch {}
      return n;
    });
  const cover: Cover = { style: cp.style, title: coverTitle, subtitle, name: cp.name, course: cp.course || new Date().toLocaleDateString(), center: cp.center, index: cp.index, tint: info?.tint ?? st.color };
  const coverPage = cp.on ? `<div class="x-sheet">${coverHtml(cover, content)}</div>` : "";
  const [busy, setBusy] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0.6);
  const html = useMemo(() => sheetHtml(title, content), [title, content]);

  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => setSt(loadStyle()), []);
  useEffect(() => {
    try {
      localStorage.setItem(KEY, JSON.stringify(st));
    } catch {}
  }, [st]);
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [onClose]);
  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setScale(Math.min(1, (e.contentRect.width - 32) / A4.w)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  useEffect(() => {
    if (document.getElementById("x-fonts")) return;
    const l = document.createElement("link");
    l.id = "x-fonts";
    l.rel = "stylesheet";
    l.href = "https://fonts.googleapis.com/css2?family=Inter:wght@400;600;700&family=Lora:wght@400;700&display=swap";
    document.head.appendChild(l);
  }, []);

  const set = (p: Partial<SheetStyle>) => setSt((s) => ({ ...s, ...p }));
  const pill = (on: boolean) => `rounded-full px-3 py-1 text-xs ${on ? "bg-ink text-white" : "bg-chip text-ink-muted hover:text-ink"}`;

  return createPortal(
    <div className="fixed inset-0 z-[70] flex items-stretch justify-center bg-ink/30 p-0 sm:p-6" role="dialog" aria-modal="true" aria-label={t("Descargar PDF")} onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="flex w-full max-w-5xl flex-col overflow-hidden bg-white shadow-2xl sm:rounded-2xl">
        <header className="flex items-center gap-3 border-b border-border-subtle px-5 py-3">
          <b className="flex-1 text-[15px]">{t("Descargar PDF")}</b>
          <button
            type="button"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              try {
                await printSheet(coverPage + html, st, title || t("Página"));
              } finally {
                setBusy(false);
              }
            }}
            className="rounded-lg bg-ink px-4 py-1.5 text-sm font-medium text-white disabled:opacity-60"
          >
            {busy ? t("Preparando…") : t("Exportar")}
          </button>
          <button type="button" onClick={onClose} aria-label={t("Cerrar")} className="rounded p-1 text-ink-muted hover:bg-chip">
            <XIcon size={18} className="block" />
          </button>
        </header>
        <div className="flex min-h-0 flex-1 flex-col md:flex-row">
          <div ref={wrap} className="min-h-0 flex-1 overflow-auto bg-[#eceae5] p-4">
            <style>{sheetCss(st)}</style>
            {cp.on && (
              <div style={{ width: A4.w * scale, height: 1123 * scale, margin: "0 auto 16px", overflow: "hidden" }}>
                <div className="shadow-lg" style={{ width: A4.w, height: 1123, padding: A4.pad, transform: `scale(${scale})`, transformOrigin: "top left", background: "#fff", colorScheme: "light" }} dangerouslySetInnerHTML={{ __html: coverPage }} />
              </div>
            )}
            <div style={{ width: A4.w * scale, margin: "0 auto" }}>
              <div className="shadow-lg" style={{ width: A4.w, padding: A4.pad, transform: `scale(${scale})`, transformOrigin: "top left", minHeight: 1123, background: "#fff", colorScheme: "light" }} dangerouslySetInnerHTML={{ __html: html }} />
            </div>
          </div>
          <aside className="flex shrink-0 flex-col gap-5 overflow-y-auto border-t border-border-subtle p-5 md:w-72 md:border-t-0 md:border-l">
            <div className="flex flex-col gap-2">
              <span className="text-xs font-semibold tracking-wide text-ink-faint uppercase">{t("Letra")}</span>
              <div className="flex flex-wrap gap-1.5">
                {(Object.keys(FONTS) as FontKey[]).map((f) => (
                  <button key={f} type="button" onClick={() => set({ font: f })} aria-pressed={st.font === f} className={pill(st.font === f)} style={{ fontFamily: FONTS[f] }}>
                    {FONT_NAME[f]}
                  </button>
                ))}
              </div>
            </div>
            <div className="flex flex-col gap-2">
              <span className="text-xs font-semibold tracking-wide text-ink-faint uppercase">{t("Color")}</span>
              <div className="flex flex-wrap items-center gap-2">
                {COLORS.map((c) => (
                  <button key={c} type="button" onClick={() => set({ color: c })} aria-pressed={st.color === c} aria-label={c} className={`size-7 rounded-full ${st.color === c ? "outline-2 outline-offset-2 outline-ink outline-solid" : ""}`} style={{ background: c }} />
                ))}
                <label className="relative grid size-7 cursor-pointer place-items-center rounded-full border border-dashed border-ink-faint text-xs text-ink-muted" title={t("Otro color")}>
                  +
                  <input type="color" value={st.color} onChange={(e) => set({ color: e.target.value })} className="absolute inset-0 cursor-pointer opacity-0" aria-label={t("Otro color")} />
                </label>
              </div>
            </div>
            <div className="flex flex-col gap-2">
              <label className="flex items-center justify-between">
                <span className="text-xs font-semibold tracking-wide text-ink-faint uppercase">{t("Portada")}</span>
                <button type="button" role="switch" aria-checked={cp.on} aria-label={t("Portada")} onClick={() => setC({ on: !cp.on })} className={`relative h-6 w-11 shrink-0 rounded-full shadow-[inset_0_0_0_1.5px_rgba(0,0,0,.08)] transition-colors ${cp.on ? "bg-[#2383e2]" : "bg-[#8f8d88]"}`}>
                  {/* Always a white knob (bg-white turns dark in dark mode). */}
                  <span className={`absolute top-[3px] size-[18px] rounded-full bg-[#fff] shadow-[0_1px_3px_rgba(0,0,0,.35)] transition-[left] ${cp.on ? "left-[23px]" : "left-[3px]"}`} />
                </button>
              </label>
              {cp.on && (
                <>
                  <div className="grid grid-cols-2 gap-1.5">
                    {COVER_STYLES.map((k) => (
                      <button key={k} type="button" onClick={() => setC({ style: k })} aria-pressed={cp.style === k} className={`relative h-[74px] overflow-hidden rounded-md border-2 bg-[#fff] text-left ${cp.style === k ? "border-[#2383e2]" : "border-transparent"}`}>
                        <Thumb k={k} color={st.color} tint={info?.tint ?? st.color} />
                        <span className="absolute right-0 bottom-0.5 left-0 text-center text-[9.5px] font-medium text-[#888]">{t(COVER_NAME[k])}</span>
                      </button>
                    ))}
                  </div>
                  <Field label={t("Título")} value={coverTitle} onChange={setCoverTitle} />
                  <Field label={t("Asignatura y unidad")} value={subtitle} onChange={setSubtitle} />
                  <Field label={t("Tu nombre")} value={cp.name} onChange={(v) => setC({ name: v })} />
                  <Field label={t("Curso · fecha")} value={cp.course} onChange={(v) => setC({ course: v })} placeholder={new Date().toLocaleDateString()} />
                  {cp.style === "formal" && (
                    <>
                      <Field label={t("Centro")} value={cp.center} onChange={(v) => setC({ center: v })} />
                      <label className="flex items-center gap-2 text-[13px]">
                        <input type="checkbox" checked={cp.index} onChange={(e) => setC({ index: e.target.checked })} /> {t("Índice con los títulos")}
                      </label>
                    </>
                  )}
                </>
              )}
            </div>
            <p className="mt-auto text-xs text-ink-faint">{t("Se abre el diálogo de imprimir: elige «Guardar como PDF».")}</p>
          </aside>
        </div>
      </div>
    </div>,
    document.body,
  );
}

const COVER_NAME: Record<CoverStyle, string> = { minimal: "Minimal", band: "Banda", notebook: "Tapa de la carpeta", formal: "Formal con índice" };

function Field({ label, value, onChange, placeholder }: { label: string; value: string; onChange: (v: string) => void; placeholder?: string }) {
  return (
    <label className="flex flex-col rounded-md bg-chip px-2.5 py-1.5">
      <span className="text-[10.5px] text-ink-faint">{label}</span>
      <input value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} className="bg-transparent text-[13px] outline-none" />
    </label>
  );
}

// Tiny drawings of each cover style for the picker.
function Thumb({ k, color, tint }: { k: CoverStyle; color: string; tint: string }) {
  if (k === "band")
    return (
      <>
        <span className="absolute inset-x-0 top-0 h-[45%]" style={{ background: color }} />
        <span className="absolute top-[52%] left-2 h-1.5 w-14 rounded-sm bg-[#333]" />
      </>
    );
  if (k === "notebook")
    return (
      <>
        <span className="absolute inset-0" style={{ background: `radial-gradient(circle at 30% 30%, #ffffff55 0 12%, transparent 13%) 0 0/14px 14px, ${tint}` }} />
        <span className="absolute inset-y-0 left-0 w-1.5 bg-black/50" />
        <span className="absolute top-5 right-3 left-4 h-5 rounded-sm bg-white" />
      </>
    );
  if (k === "formal")
    return (
      <>
        <span className="absolute top-2 right-2 left-2 h-0.5" style={{ background: color }} />
        <span className="absolute top-6 left-1/2 h-1.5 w-12 -translate-x-1/2 rounded-sm bg-[#333]" />
        <span className="absolute top-10 left-1/2 h-1 w-10 -translate-x-1/2 border-b border-dotted border-[#999]" />
        <span className="absolute top-12 left-1/2 h-1 w-10 -translate-x-1/2 border-b border-dotted border-[#999]" />
      </>
    );
  return (
    <>
      <span className="absolute top-6 left-2 h-1 w-4 rounded-sm" style={{ background: color }} />
      <span className="absolute top-8 left-2 h-1.5 w-14 rounded-sm bg-[#333]" />
    </>
  );
}
