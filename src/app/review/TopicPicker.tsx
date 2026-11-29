"use client";

import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { useT } from "@/app/LangProvider";
import { termMatches } from "@/lib/terms";
import { cardsFor, type Topic, type TopicPage } from "@/lib/topics";
import { makeCardsOnTopics, scanTopics, type ScanScope } from "./topics";

// "Creating cards / exams": the AI reads the pages, then you keep or drop
// each topic (in the list, or by tapping it in your notes) before anything
// is written. kind: what's being made; replace: the old cards go (a reset);
// tone: "dark" for Repasar (always dark), "app" follows the app's theme.
export function TopicPicker({
  scope,
  kind,
  replace = false,
  tone = "app",
  onClose,
  onDone,
}: {
  scope: ScanScope;
  kind: "cards" | "exams";
  replace?: boolean;
  tone?: "dark" | "app";
  onClose: () => void;
  onDone: (made: number) => void;
}) {
  const t = useT();
  const [phase, setPhase] = useState<"reading" | "choose" | "creating" | "done">("reading");
  const [pages, setPages] = useState<TopicPage[]>([]);
  const [error, setError] = useState<string | null>(null);
  // Topics switched off, as "pageIndex:topicId".
  const [off, setOff] = useState<Set<string>>(new Set());
  const [tab, setTab] = useState(0);
  const [hover, setHover] = useState<string | null>(null);
  const [cur, setCur] = useState(0);
  const [made, setMade] = useState(0);
  const asked = useRef(false);

  useEffect(() => {
    if (asked.current) return;
    asked.current = true;
    scanTopics(scope)
      .then((r) => {
        if (r.error || !r.pages) return setError(r.error ?? t("No he podido encontrar temas ahora. Inténtalo otra vez."));
        setPages(r.pages);
        setPhase("choose");
      })
      .catch(() => setError(t("Algo ha fallado. Vuelve a intentarlo.")));
  }, [scope, t]);

  useEffect(() => {
    if (phase === "creating") return;
    const esc = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [phase, onClose]);

  const key = (p: number, tp: Topic) => `${p}:${tp.id}`;
  const kept = (p: number) => pages[p].topics.filter((tp) => !off.has(key(p, tp)));
  const total = pages.reduce((n, pg) => n + pg.topics.length, 0);
  const keptAll = pages.flatMap((_, p) => kept(p));
  const count = pages.reduce((n, _, p) => n + cardsFor(kept(p)), 0);
  const toggle = (k: string) => setOff((s) => {
    const n = new Set(s);
    if (!n.delete(k)) n.add(k);
    return n;
  });
  const setAll = (on: boolean) => setOff(on ? new Set() : new Set(pages.flatMap((pg, p) => pg.topics.map((tp) => key(p, tp)))));

  async function create() {
    setError(null);
    setPhase("creating");
    let total = 0;
    for (let p = 0; p < pages.length; p++) {
      setCur(p);
      const r = await makeCardsOnTopics({ pursuitId: scope.pursuitId, noteId: pages[p].id, topics: kept(p).map(({ title, count }) => ({ title, count })), replace }).catch(() => ({ error: t("Algo ha fallado. Vuelve a intentarlo."), count: 0 }));
      if (r.error) {
        setError(r.error);
        setPhase("choose");
        return;
      }
      total += r.count ?? 0;
    }
    setMade(total);
    setPhase("done");
    onDone(total);
  }

  const dark = tone === "dark";
  const c = {
    panel: dark ? "bg-[#232328] text-white border-[#33333a]" : "bg-white text-ink border-border-subtle",
    muted: dark ? "text-[#9a9aa3]" : "text-ink-faint",
    pane: dark ? "bg-[#1b1b1f] border-[#33333a]" : "bg-callout border-border-subtle",
    row: dark ? "bg-[#27272d]" : "bg-chip",
    rowHover: dark ? "bg-[#30303a] ring-1 ring-[#6db3ff]" : "bg-accent-soft ring-1 ring-accent",
    chip: dark ? "bg-[#2c2c33] hover:bg-[#34343c] text-white" : "bg-chip hover:bg-hover text-ink",
    off: dark ? "text-[#6b6b75]" : "text-ink-faint",
    line: dark ? "border-[#33333a]" : "border-border-subtle",
    link: dark ? "text-[#6db3ff]" : "text-accent",
  };
  const title = kind === "cards" ? t("Creando tarjetas") : t("Creando exámenes");
  const page = pages[tab];

  return (
    <div role="dialog" aria-modal="true" aria-label={title} className="fixed inset-0 z-[90] grid place-items-center bg-black/60 p-4" onMouseDown={(e) => e.target === e.currentTarget && phase !== "creating" && onClose()}>
      <div className={`flex max-h-[92vh] w-full max-w-[1000px] flex-col overflow-hidden rounded-2xl border shadow-2xl ${c.panel}`}>
        <header className="flex items-center gap-3 px-6 pt-5 pb-3">
          <span className="grid size-8 place-items-center rounded-full bg-[#2383e2]/20 text-sm text-[#6db3ff]" aria-hidden>✦</span>
          <h2 className="flex-1 text-xl font-extrabold">{title}</h2>
          {phase !== "creating" && (
            <button type="button" onClick={onClose} aria-label={t("Cerrar")} className={`rounded-md px-2 py-1 text-lg ${c.muted} hover:opacity-80`}>
              ✕
            </button>
          )}
        </header>

        {phase === "reading" && (
          <div className="flex flex-1 flex-col items-center justify-center gap-4 px-6 py-16 text-center">
            {error ? (
              <>
                <p className="text-sm text-red-500">{error}</p>
                <button type="button" onClick={onClose} className={`rounded-xl px-5 py-2.5 text-sm font-bold ${c.chip}`}>{t("Cerrar")}</button>
              </>
            ) : (
              <>
                <span aria-hidden className="size-9 animate-spin rounded-full border-[3px] border-[#2383e2]/25 border-t-[#2383e2]" />
                <p className={`text-sm ${c.muted}`}>{t("Leyendo tus apuntes…")}</p>
              </>
            )}
          </div>
        )}

        {(phase === "choose" || phase === "creating") && page && (
          <div className="grid min-h-0 flex-1 gap-4 overflow-y-auto px-6 pb-4 md:grid-cols-2">
            {/* The notes, with each topic underlined where it appears. */}
            <div className={`flex min-h-0 flex-col rounded-xl border p-3 ${c.pane}`}>
              <div className="mb-3 flex flex-wrap gap-1.5">
                {pages.map((pg, i) => (
                  <button key={pg.id} type="button" onClick={() => setTab(i)} className={`max-w-full truncate rounded-full px-3 py-1 text-[11.5px] font-semibold ${i === tab ? "bg-[#2383e2] font-extrabold text-white" : c.chip}`}>
                    {pg.title} · {pg.topics.filter((tp) => !off.has(key(i, tp))).length}/{pg.topics.length}
                  </button>
                ))}
              </div>
              <h3 className="mb-2 text-lg font-extrabold">{page.title}</h3>
              <div className="max-h-[42vh] min-h-0 flex-1 overflow-y-auto pr-1 text-[13.5px] leading-[2]">
                <NotesText page={page} pageIndex={tab} off={off} hover={hover} onToggle={toggle} onHover={setHover} dark={dark} locked={phase === "creating"} />
              </div>
            </div>

            {/* The topics, grouped by page. */}
            <div className="flex min-h-0 flex-col">
              {phase === "choose" && (
                <div className="mb-2 flex items-center gap-2 text-[13px] font-bold">
                  <button type="button" onClick={() => setAll(true)} className={c.link}>{t("Marcar todos")}</button>
                  <span className={c.muted}>·</span>
                  <button type="button" onClick={() => setAll(false)} className={c.link}>{t("Ninguno")}</button>
                  <span className={`ml-auto text-xs font-medium ${c.muted}`}>{t("{0} temas", { 0: total })}</span>
                </div>
              )}
              <div className="min-h-0 flex-1 overflow-y-auto pr-1">
                {pages.map((pg, p) => (
                  <Fragment key={pg.id}>
                    <p className="mt-2 mb-1 px-1 text-[11px] font-extrabold tracking-wide text-[#7c7c86] uppercase first:mt-0">{pg.title} · {t("{0} temas", { 0: pg.topics.length })}</p>
                    {pg.topics.map((tp) => {
                      const k = key(p, tp);
                      const on = !off.has(k);
                      if (phase === "creating") {
                        const st = !on ? "left" : p < cur ? "ready" : p === cur ? "writing" : "waiting";
                        return (
                          <div key={k} className={`mb-1 flex items-center gap-3 rounded-lg px-3 py-2 text-[14px] ${st === "left" ? "" : c.row}`}>
                            <StatusDot st={st} />
                            <span className={`flex-1 ${st === "ready" || st === "writing" ? "font-bold" : c.off}`}>{tp.title}</span>
                            <span className={`text-xs ${st === "ready" ? "text-emerald-500" : c.muted}`}>{st === "ready" ? t("listo") : st === "writing" ? t("escribiendo…") : st === "waiting" ? t("en espera") : t("descartado")}</span>
                          </div>
                        );
                      }
                      return (
                        <button key={k} type="button" onClick={() => toggle(k)} onMouseEnter={() => setHover(k)} onMouseLeave={() => setHover(null)} className={`mb-1 flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-[14.5px] ${hover === k ? c.rowHover : on ? c.row : ""}`}>
                          <Check on={on} dark={dark} />
                          <span className={`flex-1 ${on ? "font-bold" : c.off}`}>{tp.title}</span>
                          <span className={`text-xs font-semibold ${on ? c.muted : c.off}`}>{kind === "cards" ? t("~{0} tarjetas", { 0: tp.count }) : t("~{0} exámenes", { 0: tp.count })}</span>
                        </button>
                      );
                    })}
                  </Fragment>
                ))}
              </div>
            </div>
          </div>
        )}

        {phase === "done" && (
          <div className="flex flex-1 flex-col items-center justify-center gap-4 px-6 py-16 text-center">
            <span className="grid size-12 place-items-center rounded-full bg-emerald-500 text-2xl text-white" aria-hidden>✓</span>
            <p className="text-lg font-bold">{kind === "cards" ? t("Listo: {0} tarjetas nuevas.", { 0: made }) : t("Listo: {0} exámenes nuevos.", { 0: made })}</p>
            <button type="button" onClick={onClose} className="rounded-xl bg-[#2383e2] px-6 py-2.5 text-sm font-extrabold text-white hover:brightness-95">{t("Cerrar")}</button>
          </div>
        )}

        {(phase === "choose" || phase === "creating") && (
          <footer className={`flex flex-wrap items-center gap-3 border-t px-6 py-4 ${c.line}`}>
            {phase === "choose" ? (
              <>
                <div className="min-w-0 flex-1">
                  <p className="text-[15px] font-extrabold">{kind === "cards" ? t("{0} de {1} temas · ~{2} tarjetas", { 0: keptAll.length, 1: total, 2: count }) : t("{0} de {1} temas · ~{2} exámenes", { 0: keptAll.length, 1: total, 2: count })}</p>
                  {error && <p className="mt-0.5 text-xs text-red-500">{error}</p>}
                </div>
                <button type="button" onClick={onClose} className={`rounded-xl px-6 py-3 text-sm font-bold ${c.chip}`}>{t("Cancelar")}</button>
                <button type="button" onClick={() => void create()} disabled={keptAll.length === 0 && !replace} className="rounded-xl bg-[#2383e2] px-6 py-3 text-sm font-extrabold text-white hover:brightness-95 disabled:opacity-40">
                  {kind === "cards" ? t("Crear {0} tarjetas", { 0: count }) : t("Crear {0} exámenes", { 0: count })}
                </button>
              </>
            ) : (
              <div className="flex-1">
                <div className={`h-2 overflow-hidden rounded-full ${dark ? "bg-[#33333a]" : "bg-hover"}`}>
                  <div className="h-full rounded-full bg-[#2383e2] transition-[width] duration-500" style={{ width: `${Math.round(((cur + 0.5) / pages.length) * 100)}%` }} />
                </div>
              </div>
            )}
          </footer>
        )}
      </div>
    </div>
  );
}

// A page's text in paragraphs, each topic's term underlined with a dotted
// line where it first appears: tap it to keep or drop the topic.
function NotesText({ page, pageIndex, off, hover, onToggle, onHover, dark, locked }: { page: TopicPage; pageIndex: number; off: Set<string>; hover: string | null; onToggle: (k: string) => void; onHover: (k: string | null) => void; dark: boolean; locked: boolean }) {
  const withTerm = useMemo(() => page.topics.filter((tp) => tp.term), [page]);
  const paragraphs = useMemo(() => {
    const seen = new Set<number>();
    return page.text.split(/\n+/).map((para) => {
      const parts: { text: string; topic: Topic | null }[] = [];
      let at = 0;
      for (const m of termMatches(para, withTerm.map((tp) => tp.term!), seen)) {
        if (m.from > at) parts.push({ text: para.slice(at, m.from), topic: null });
        parts.push({ text: para.slice(m.from, m.to), topic: withTerm[m.index] });
        at = m.to;
      }
      if (at < para.length) parts.push({ text: para.slice(at), topic: null });
      return parts;
    });
  }, [page, withTerm]);
  return (
    <>
      {paragraphs.map((parts, i) => (
        <p key={i} className="mb-1">
          {parts.map((p, j) => {
            if (!p.topic) return <Fragment key={j}>{p.text}</Fragment>;
            const k = `${pageIndex}:${p.topic.id}`;
            const on = !off.has(k);
            return (
              <button
                key={j}
                type="button"
                disabled={locked}
                onClick={() => onToggle(k)}
                onMouseEnter={() => onHover(k)}
                onMouseLeave={() => onHover(null)}
                className={`font-bold underline decoration-dotted decoration-2 underline-offset-[5px] ${hover === k ? "text-[#2383e2]" : on ? "" : dark ? "text-[#8a8a93]" : "text-ink-faint"} ${on ? "decoration-[#2383e2]" : "decoration-[#8a8a93]"}`}
              >
                {p.text}
              </button>
            );
          })}
        </p>
      ))}
    </>
  );
}

function Check({ on, dark }: { on: boolean; dark: boolean }) {
  return on ? (
    <span className="grid size-5 shrink-0 place-items-center rounded-md bg-[#2383e2] text-[13px] leading-none text-white" aria-hidden>✓</span>
  ) : (
    <span className={`size-5 shrink-0 rounded-md border-[1.5px] ${dark ? "border-[#5a5a64]" : "border-ink-faint"}`} aria-hidden />
  );
}

function StatusDot({ st }: { st: "ready" | "writing" | "waiting" | "left" }) {
  if (st === "ready") return <span className="grid size-5 shrink-0 place-items-center rounded-full bg-emerald-500 text-[11px] text-white" aria-hidden>✓</span>;
  if (st === "writing") return <span className="size-5 shrink-0 animate-spin rounded-full border-2 border-[#2383e2]/30 border-t-[#2383e2]" aria-hidden />;
  return <span className={`size-5 shrink-0 rounded-full border-2 ${st === "left" ? "border-dashed border-[#55555d]" : "border-[#5a5a64]"}`} aria-hidden />;
}
