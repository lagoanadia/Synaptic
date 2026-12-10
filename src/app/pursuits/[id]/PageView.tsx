"use client";

import { ask } from "@/app/ui/PopupHost";
import { useT } from "@/app/LangProvider";
import Link from "next/link";
import { useEffect, useRef, useState, useSyncExternalStore, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CardsIcon, CheckIcon, SlidesIcon } from "@/app/icons";
import { RichEditor } from "../../editor/RichEditor";
import { createBoard, generateMindMap } from "./boards";
import { splitTitle, withTitle } from "@/lib/text";
import { docToText, textToDoc } from "@/lib/richText";
import type { Editor } from "@tiptap/core";
import { uploadToBlob } from "@/lib/blobUpload";
import { SlidePanel } from "./SlidePanel";
import { OPEN_PDF_EVENT, type OpenPdfDetail } from "@/app/editor/pdfCard";
import { saveSlideDeck } from "./actions";
import { VoiceNote } from "./VoiceNote";
import { ExportPdfDialog } from "./ExportPdfDialog";
import { TopicPicker } from "@/app/review/TopicPicker";
import { RichContent } from "./RichContent";
import { Popover } from "@/app/ui/Popover";
import { compose, defaultChoices, pairParts, type Choice, type Part } from "@/lib/versionParts";
import type { TermHint } from "@/lib/terms";
import {
  addToMap,
  cardFromSelection,
  deleteBrainDump,
  deleteNote,
  organizeDumps,
  reorganizeDump,
  reorganizeFromScratch,
  settleVersion,
  updateBrainDump,
  transcribeSlide,
  updateNote,
} from "./actions";

type Props = {
  pursuit: { id: string; title: string };
  crumbs: { label: string; href?: string }[];
  dump: { id: string; content: string; updatedAt: string } | null;
  note: { id: string; content: string; updatedAt: string } | null;
  slides: { decks: { name: string; url: string }[]; classroomCourseId: string | null; classroomUnit: string | null };
  // The handwritten version changed after it was organized.
  stale?: boolean;
  // For the PDF cover: subject, unit, your name, the folder's colour.
  exportInfo?: { subject: string; unit: string | null; author: string | null; tint: string };
  terms: TermHint[];
};

const SparklesIcon = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" aria-hidden>
    <path d="M10 3.5 11.8 8l4.7 1.8-4.7 1.8L10 16l-1.8-4.4L3.5 9.8 8.2 8z" />
    <path d="M17.5 14l.9 2.1 2.1.9-2.1.9-.9 2.1-.9-2.1-2.1-.9 2.1-.9z" />
  </svg>
);
const PencilIcon = () => (
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" aria-hidden>
    <path d="M4 20h4L19 9l-4-4L4 16z" />
  </svg>
);
const SaveIcon = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" aria-hidden>
    <path d="M5 4h11l3 3v13H5z" />
    <path d="M8 4v5h7V4M8 20v-6h8v6" />
  </svg>
);

// A page, editable in place. Top right, icons only: organized ✦ /
// original ✎, the slides split, save (Ctrl+S; a ✓ shows for a moment),
// and ⋯ for the rest.
export function PageView({ pursuit, crumbs, dump, note, slides, terms, stale: staleAtLoad = false, exportInfo }: Props) {
  const t = useT();
  const router = useRouter();
  const [view, setView] = useState<"organized" | "original">(note ? "organized" : "original");
  // The title has its own field; the editor holds the rest. Stored as the
  // content's first "# " line, like before.
  const [parts] = useState(() => ({ organized: splitTitle(note?.content ?? ""), original: splitTitle(dump?.content ?? "") }));
  const [drafts, setDrafts] = useState({ organized: parts.organized.body, original: parts.original.body });
  const [titles, setTitles] = useState({
    organized: parts.organized.title ?? parts.original.title ?? "",
    original: parts.original.title ?? parts.organized.title ?? "",
  });
  const [dirty, setDirty] = useState({ organized: false, original: false });
  // What's saved of each version, to tell a real change from the editor
  // just tidying the format when it opens (that isn't "unsaved").
  const [savedBodies, setSavedBodies] = useState({ organized: parts.organized.body, original: parts.original.body });
  const same = (a: string, b: string) => a === b || docToText(textToDoc(a)).trimEnd() === docToText(textToDoc(b)).trimEnd();
  const editorRef = useRef<Editor | null>(null);
  const versions = useRef({ organized: note?.updatedAt ?? "", original: dump?.updatedAt ?? "" });
  const [split, setSplit] = useState(false);
  // How wide the page is: the usual width or a wide one (pictures, columns);
  // remembered on this device.
  const wide = useSyncExternalStore(
    (cb) => {
      window.addEventListener("page-wide", cb);
      return () => window.removeEventListener("page-wide", cb);
    },
    () => {
      try {
        return localStorage.getItem("page-wide") === "1";
      } catch {
        return false;
      }
    },
    () => false,
  );
  const toggleWide = () => {
    try {
      localStorage.setItem("page-wide", wide ? "0" : "1");
    } catch {}
    window.dispatchEvent(new Event("page-wide"));
  };
  // A PDF card was clicked: open the slides panel with that PDF.
  const [pdfRequest, setPdfRequest] = useState<(OpenPdfDetail & { n: number }) | null>(null);
  useEffect(() => {
    const onOpen = (e: Event) => {
      const d = (e as CustomEvent<OpenPdfDetail>).detail;
      if (!d?.url) return;
      setSplit(true);
      setPdfRequest({ ...d, n: Date.now() });
    };
    window.addEventListener(OPEN_PDF_EVENT, onOpen);
    return () => window.removeEventListener(OPEN_PDF_EVENT, onOpen);
  }, []);
  const [saved, setSaved] = useState(false);
  const [menu, setMenu] = useState(false);
  // ▾ next to ✦ / ✎: "Elegir versión definitiva" and "Organizar de nuevo".
  const [versionMenu, setVersionMenu] = useState(false);
  const caret = useRef<HTMLButtonElement>(null);
  // Choose mode: the page in parts, each the AI's or the student's.
  const [choosing, setChoosing] = useState<{ parts: Part[]; choices: Choice[] } | null>(null);
  const [exporting, setExporting] = useState(false);
  const [picking, setPicking] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  // The handwritten version has changes the organized one doesn't have yet.
  const [stale, setStale] = useState(staleAtLoad);
  // Bumped to reload the editor after the organized text changes on the server.
  const [rev, setRev] = useState(0);

  // ✦ while it glows: add what's new in the handwritten version to the
  // organized one, keeping everything that was already there.
  function addNew() {
    if (!dump || !note) return;
    setMessage(null);
    start(async () => {
      // Unsaved changes are saved first, so nothing is lost or left out.
      for (const v of ["original", "organized"] as const) {
        if (!dirty[v]) continue;
        const err = await persist(v);
        if (err) return setMessage(err);
      }
      const r = await reorganizeDump(pursuit.id, dump.id);
      if (r.error || r.content === undefined) return setMessage(r.error ?? t("Inténtalo de nuevo"));
      const fresh = splitTitle(r.content);
      setDrafts((d) => ({ ...d, organized: fresh.body }));
      setSavedBodies((b) => ({ ...b, organized: fresh.body }));
      setTitles((tt) => ({ ...tt, organized: fresh.title ?? tt.organized }));
      if (r.updatedAt) versions.current.organized = r.updatedAt;
      setStale(false);
      setView("organized");
      setRev((n) => n + 1);
      setMessage(r.added ? t("Añadido lo nuevo a la versión organizada") : t("No había nada nuevo que añadir"));
    });
  }
  const [pending, start] = useTransition();
  const back = `/pursuits/${pursuit.id}`;

  // The note's saved version, kept in step with a newly arrived note.
  useEffect(() => {
    if (note) versions.current.organized = note.updatedAt;
  }, [note?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // Organizing with AI creates the note after this page loaded: when it
  // arrives (or another note replaces it), load it and show it.
  const [noteId, setNoteId] = useState(note?.id ?? null);
  if ((note?.id ?? null) !== noteId) {
    setNoteId(note?.id ?? null);
    if (note) {
      const fresh = splitTitle(note.content);
      setDrafts((d) => ({ ...d, organized: fresh.body }));
      setSavedBodies((b) => ({ ...b, organized: fresh.body }));
      setTitles((t) => ({ ...t, organized: fresh.title ?? t.original }));
      setDirty((d) => ({ ...d, organized: false }));
      setView("organized");
    }
  }

  // What's on screen right now: a save that finishes after you kept typing
  // must not mark the newer text as saved.
  const latest = useRef({ drafts, titles });
  useEffect(() => {
    latest.current = { drafts, titles };
  });

  // Saves one version; an error message or null.
  async function persist(v: "organized" | "original"): Promise<string | null> {
    const text = withTitle(titles[v], drafts[v]);
    let r: { error: string | null; updatedAt?: string };
    if (v === "organized" && note) r = await updateNote(pursuit.id, note.id, text, versions.current.organized);
    else if (v === "original" && dump) {
      const fd = new FormData();
      fd.set("content", text);
      fd.set("expectedUpdatedAt", versions.current.original);
      r = await updateBrainDump(pursuit.id, dump.id, { error: null }, fd);
    } else return null;
    if (r.error) return r.error;
    if (r.updatedAt) versions.current[v] = r.updatedAt;
    setSavedBodies((b) => ({ ...b, [v]: drafts[v] }));
    const unchanged = latest.current.drafts[v] === drafts[v] && latest.current.titles[v] === titles[v];
    setDirty((d) => ({ ...d, [v]: !unchanged }));
    return null;
  }

  function save() {
    if (!dirty[view] || pending) return;
    const v = view;
    setMessage(null);
    start(async () => {
      const err = await persist(v);
      if (err) return setMessage(err);
      setSaved(true);
      if (v === "original" && note) setStale(true);
      // Lines typed or pasted as "- item" in a paragraph become a real list
      // (with their indentation) as soon as you save.
      const ed = editorRef.current;
      if (ed && v === view && /(^|\n)[ \t]*([-*•]|\d+[.)])\s+\S/.test(drafts[v])) {
        const doc = textToDoc(drafts[v]);
        if (JSON.stringify(doc.content?.map((n) => n.type)) !== JSON.stringify(ed.getJSON().content?.map((n) => n.type))) ed.commands.setContent(doc, { emitUpdate: false });
      }
    });
  }

  // The ✓ shows for a moment after each save.
  useEffect(() => {
    if (!saved) return;
    const t = window.setTimeout(() => setSaved(false), 1600);
    return () => window.clearTimeout(t);
  }, [saved]);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        save();
      }
    }
    // Something in the page asks to be kept now (a whiteboard's ✓).
    const onAsk = () => save();
    window.addEventListener("keydown", onKey);
    window.addEventListener("page:save", onAsk);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("page:save", onAsk);
    };
  });

  // Leaving with unsaved changes asks first.
  const anyDirty = dirty.organized || dirty.original;
  useEffect(() => {
    if (!anyDirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [anyDirty]);

  // Autosave: a few seconds after you stop typing, at least every 2 minutes
  // while you keep going, and when you switch away from the tab. Quiet: no
  // list tidy-up under your cursor (Ctrl+S still does that).
  const autosaving = useRef(false);
  const autosave = useRef<() => Promise<void>>(async () => {});
  useEffect(() => {
    autosave.current = async () => {
      if (autosaving.current || pending) return;
      autosaving.current = true;
      try {
        for (const v of [view, view === "organized" ? "original" : "organized"] as const) {
          if (!dirty[v]) continue;
          const err = await persist(v);
          if (err) return setMessage(err);
          setSaved(true);
          if (v === "original" && note) setStale(true);
        }
      } finally {
        autosaving.current = false;
      }
    };
  });
  useEffect(() => {
    if (!dirty.organized && !dirty.original) return;
    const id = window.setTimeout(() => void autosave.current(), 5000);
    return () => window.clearTimeout(id);
  }, [drafts, titles, dirty]);
  useEffect(() => {
    if (!anyDirty) return;
    const id = window.setInterval(() => void autosave.current(), 120_000);
    return () => window.clearInterval(id);
  }, [anyDirty]);
  useEffect(() => {
    const away = () => {
      if (document.hidden) void autosave.current();
    };
    document.addEventListener("visibilitychange", away);
    return () => document.removeEventListener("visibilitychange", away);
  }, []);

  function run(fn: () => Promise<{ error: string | null } | void>, ok?: string) {
    setMessage(null);
    start(async () => {
      const r = await fn();
      if (r && r.error) setMessage(r.error);
      else {
        if (ok) setMessage(ok);
        router.refresh();
      }
    });
  }

  function startChoosing() {
    setVersionMenu(false);
    setMessage(null);
    start(async () => {
      // Unsaved changes first, so the parts are what's really there.
      for (const v of ["original", "organized"] as const) {
        if (!dirty[v]) continue;
        const err = await persist(v);
        if (err) return setMessage(err);
      }
      const parts = pairParts(drafts.original, drafts.organized);
      setChoosing({ parts, choices: defaultChoices(parts) });
    });
  }

  function settle() {
    if (!choosing || !dump) return;
    const body = compose(choosing.parts, choosing.choices);
    const title = titles.organized || titles.original;
    setMessage(null);
    start(async () => {
      const r = await settleVersion(pursuit.id, dump.id, withTitle(title, body));
      if (r.error) return setMessage(r.error);
      // One page from now on: the original holds it, no ✦ / ✎.
      if (r.updatedAt) versions.current.original = r.updatedAt;
      setDrafts((d) => ({ ...d, original: body }));
      setSavedBodies((b) => ({ ...b, original: body }));
      setTitles((tt) => ({ ...tt, original: title }));
      setStale(false);
      setView("original");
      setChoosing(null);
      setRev((n) => n + 1);
      router.refresh();
    });
  }

  const icon = "grid size-8 place-items-center rounded-md text-ink-muted hover:bg-chip hover:text-ink disabled:opacity-40";
  const content = drafts[view];

  const page = (
    <article data-print-root className="flex min-w-0 flex-col gap-4">
      <input
        value={titles[view]}
        onChange={(e) => {
          setTitles((t) => ({ ...t, [view]: e.target.value }));
          setDirty((d) => ({ ...d, [view]: true }));
        }}
        placeholder={t("Sin título")}
        aria-label={t("Título")}
        className="w-full bg-transparent text-[2.1rem] leading-tight font-bold tracking-tight outline-none placeholder:text-ink-faint/50"
      />
      <RichEditor
        key={`${view}-${rev}`}
        editorRef={editorRef}
        bare
        initialText={content}
        onChange={(text) => {
          setDrafts((d) => ({ ...d, [view]: text }));
          const changed = !same(text, savedBodies[view]);
          setDirty((d) => (d[view] === changed ? d : { ...d, [view]: changed }));
        }}
        onUploadImage={(file) => uploadToBlob(pursuit.id, file, file.name, "image")}
        onImageToText={(image) => transcribeSlide(pursuit.id, image)}
        onUploadPdf={async (file) => {
          const url = await uploadToBlob(pursuit.id, file, file.name, "slides");
          // Also among the folder's slides, so the panel's "+" lists it.
          saveSlideDeck(pursuit.id, file.name, url, file.size, dump?.id).catch(() => {});
          return url;
        }}
        onCard={(text) => cardFromSelection(pursuit.id, text, note?.id ?? null)}
        onMap={async (text) => {
          const r = await addToMap(pursuit.id, { dumpId: dump?.id ?? null, noteId: note?.id ?? null }, text);
          if (!r.error) router.refresh();
          return r;
        }}
        terms={terms}
        onBoard={() => createBoard(pursuit.id)}
        onMindMap={(selected) => generateMindMap(pursuit.id, selected ?? `${titles[view]}\n${drafts[view]}`)}
        toolbarExtras={<VoiceNote pursuitId={pursuit.id} editorRef={editorRef} />}
        placeholder={t("Escribe, o pulsa / para añadir un bloque")}
      />
    </article>
  );

  // Choose mode: every part shows the AI's version or the student's; a tap
  // on ✦ IA / ✎ Mía swaps it. The bar below sets the page for good.
  const pick = (k: number, c: Choice) => setChoosing((ch) => ch && { ...ch, choices: ch.choices.map((x, j) => (j === k ? c : x)) });
  const chooser = choosing && (
    <article className="flex min-w-0 flex-col gap-2 pb-24">
      <h1 className="mb-2 text-[2.1rem] leading-tight font-bold tracking-tight">{titles.organized || titles.original || t("Sin título")}</h1>
      {choosing.parts.map((p, k) => {
        const c = choosing.choices[k];
        const text = c === "mine" ? p.mine : p.ia;
        return (
          <section key={k} className={`relative rounded-xl px-4 py-3 pr-32 transition-colors ${c === "mine" ? "bg-[#fbf7ee] dark:bg-[#2b261c]" : "bg-[#f4f9fe] dark:bg-[#1c2531]"}`}>
            <span className="absolute top-3 right-3 flex gap-1 text-[11.5px] font-bold">
              <button
                type="button"
                disabled={!p.ia}
                onClick={() => pick(k, "ia")}
                aria-pressed={c === "ia"}
                className={`rounded-full px-2.5 py-1 disabled:opacity-30 ${c === "ia" ? "bg-[#2383e2] text-white" : "bg-chip text-ink-faint hover:text-ink"}`}
              >
                ✦ IA
              </button>
              <button
                type="button"
                disabled={!p.mine}
                onClick={() => pick(k, "mine")}
                aria-pressed={c === "mine"}
                className={`rounded-full px-2.5 py-1 disabled:opacity-30 ${c === "mine" ? "bg-[#c99a2e] text-white" : "bg-chip text-ink-faint hover:text-ink"}`}
              >
                ✎ {t("Mía")}
              </button>
            </span>
            {text ? <RichContent content={text} paragraphClassName="text-[15px] leading-relaxed whitespace-pre-wrap" /> : <p className="text-sm text-ink-faint italic">{t("Esta parte no estará")}</p>}
          </section>
        );
      })}
      <div className="pop-panel sticky bottom-4 z-20 mx-auto mt-4 flex flex-wrap items-center justify-center gap-2 rounded-2xl bg-white p-2 shadow-[0_0_0_1px_rgba(15,15,15,.07),0_12px_30px_-10px_rgba(15,15,15,.3)]">
        <button type="button" onClick={() => setChoosing((ch) => ch && { ...ch, choices: ch.parts.map((p) => (p.ia ? "ia" : "mine")) })} className="rounded-full bg-[#e1effc] px-4 py-2 text-[13px] font-bold text-[#1a6fc4] hover:brightness-95 dark:bg-[#1d3550] dark:text-[#8cc4ff]">
          ✦ {t("Todo IA")}
        </button>
        <button type="button" onClick={() => setChoosing((ch) => ch && { ...ch, choices: ch.parts.map((p) => (p.mine ? "mine" : "ia")) })} className="rounded-full bg-[#fdebd6] px-4 py-2 text-[13px] font-bold text-[#c2620f] hover:brightness-95 dark:bg-[#43301a] dark:text-[#f5b36b]">
          ✎ {t("Todo mío")}
        </button>
        <button type="button" onClick={() => setChoosing(null)} className="rounded-full bg-[#fbe3ee] px-4 py-2 text-[13px] font-bold text-[#c02f74] hover:brightness-95 dark:bg-[#45202f] dark:text-[#f59ac4]">
          {t("Cancelar")}
        </button>
        <button type="button" onClick={settle} disabled={pending} className="rounded-full bg-[#1baf7a] px-4 py-2 text-[13px] font-bold text-white hover:brightness-95 disabled:opacity-60">
          ✓ {t("Fijar así")}
        </button>
      </div>
    </article>
  );
  const body = chooser || page;

  return (
    <div className={`mx-auto flex w-full flex-1 flex-col gap-6 px-6 py-8 sm:px-12 ${split ? "max-w-[1800px]" : wide ? "max-w-[1320px]" : "max-w-[900px]"}`}>
      <header className="flex items-center gap-3">
        <nav className="min-w-0 flex-1 truncate text-sm text-ink-faint" aria-label={t("Ruta")}>
          {crumbs.map((c, i) => (
            <span key={i}>
              {i > 0 && <span className="mx-1.5">/</span>}
              {c.href ? (
                <Link href={c.href} className="hover:text-ink hover:underline">
                  {c.label}
                </Link>
              ) : (
                <span className="text-ink-muted">{c.label}</span>
              )}
            </span>
          ))}
        </nav>
        <div className="relative flex items-center gap-1.5">
          {/* The AI is working (organizing, cards…): say so, it takes a few seconds. */}
          {pending && (
            <span role="status" className="flex items-center gap-1.5 rounded-full bg-accent-soft px-2.5 py-1 text-xs font-semibold text-accent">
              <span aria-hidden className="block size-3 animate-spin rounded-full border-2 border-current/25 border-t-current" />
              {t("Trabajando…")}
            </span>
          )}
          {note && dump ? (
            <span className="flex rounded-lg bg-white p-0.5 shadow-[0_0_0_1px_rgba(15,15,15,.06),0_2px_6px_rgba(15,15,15,.06)]" role="tablist" aria-label={t("Versión")}>
              {(["organized", "original"] as const).map((v) => (
                <button
                  key={v}
                  type="button"
                  role="tab"
                  aria-selected={view === v}
                  title={v === "organized" ? (stale ? t("Hay cambios: pulsa para añadir lo nuevo a la versión organizada") : t("Organizada")) : "Original"}
                  aria-label={v === "organized" ? t("Organizada") : "Original"}
                  onClick={() => (v === "organized" && stale ? addNew() : setView(v))}
                  className={`relative grid size-7 place-items-center rounded-md ${v === "organized" && stale ? "animate-pulse bg-accent-soft text-accent shadow-[inset_0_0_0_1.5px_var(--color-accent)]" : view === v ? "bg-chip text-ink" : "text-ink-faint hover:text-ink"}`}
                >
                  {v === "organized" ? (pending ? <span aria-hidden className="block size-3.5 animate-spin rounded-full border-2 border-current/25 border-t-current" /> : <SparklesIcon />) : <PencilIcon />}
                </button>
              ))}
              <button
                ref={caret}
                type="button"
                onClick={() => setVersionMenu((o) => !o)}
                aria-expanded={versionMenu}
                title={t("Más sobre las versiones")}
                aria-label={t("Más sobre las versiones")}
                className={`ml-0.5 grid h-7 w-4 place-items-center rounded-md border-l border-border-subtle text-ink-faint hover:text-ink ${versionMenu ? "text-ink" : ""}`}
              >
                <svg width="9" height="9" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
                  <path d="M5 8h14l-7 9z" />
                </svg>
              </button>
              <Popover anchor={caret} open={versionMenu} onClose={() => setVersionMenu(false)} align="end" label={t("Versiones")}>
                <div className="flex min-w-52 flex-col p-1 text-sm">
                  <button type="button" disabled={pending} onClick={startChoosing} className="flex items-center gap-2.5 rounded-md px-2.5 py-1.5 text-left hover:bg-hover disabled:opacity-50">
                    <CheckIcon size={14} />
                    {t("Elegir versión definitiva")}
                  </button>
                  <button
                    type="button"
                    disabled={pending}
                    onClick={() => {
                      setVersionMenu(false);
                      run(() => reorganizeFromScratch(pursuit.id, dump.id));
                    }}
                    className="flex items-center gap-2.5 rounded-md px-2.5 py-1.5 text-left hover:bg-hover disabled:opacity-50"
                  >
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                      <path d="M20 12a8 8 0 1 1-2.3-5.7M20 4v4h-4" />
                    </svg>
                    {t("Organizar de nuevo")}
                  </button>
                </div>
              </Popover>
            </span>
          ) : (
            dump && (
              <button type="button" disabled={pending} onClick={() => run(() => organizeDumps(pursuit.id, [dump.id]))} title={t("Organizar")} aria-label={t("Organizar")} className={icon}>
                {pending ? <span aria-hidden className="block size-3.5 animate-spin rounded-full border-2 border-current/25 border-t-current" /> : <SparklesIcon />}
              </button>
            )
          )}
          <button
            type="button"
            onClick={toggleWide}
            aria-pressed={wide}
            title={wide ? t("Página más estrecha") : t("Página más ancha")}
            aria-label={wide ? t("Página más estrecha") : t("Página más ancha")}
            className={`${icon} ${wide ? "bg-accent-soft text-accent hover:bg-accent-soft hover:text-accent" : ""}`}
          >
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              {wide ? <path d="M3 12h7M7 8l3 4-3 4M21 12h-7M17 8l-3 4 3 4" /> : <path d="M10 12H3M6 8l-3 4 3 4M14 12h7M18 8l3 4-3 4" />}
            </svg>
          </button>
          <button
            type="button"
            onClick={() => setSplit((s) => !s)}
            aria-pressed={split}
            title={t("Diapositivas al lado")}
            aria-label={t("Diapositivas al lado")}
            className={`${icon} ${split ? "bg-accent-soft text-accent hover:bg-accent-soft hover:text-accent" : ""}`}
          >
            <SlidesIcon size={17} />
          </button>
          <button type="button" onClick={save} disabled={!dirty[view] || pending} title={t("Guardar (Ctrl+S)")} aria-label={t("Guardar")} className={icon}>
            <SaveIcon />
          </button>
          <span className={`grid size-7 place-items-center rounded-full bg-[#e8f3ec] text-[#448361] transition-opacity duration-300 ${saved ? "opacity-100" : "opacity-0"}`} aria-live="polite">
            {saved && <CheckIcon size={14} className="block" />}
            <span className="sr-only">{saved ? "Guardado" : ""}</span>
          </span>
          <button type="button" onClick={() => setMenu((m) => !m)} aria-label={t("Más")} title={t("Más")} className={icon}>
            ⋯
          </button>
          {menu && (
            <div className="absolute top-full right-0 z-20 mt-1 w-52 rounded-lg bg-white p-1 text-sm shadow-[0_0_0_1px_rgba(15,15,15,.05),0_10px_26px_rgba(15,15,15,.16)]">
              {dump && (
                <>
                  {/* On just this page: the Kahoot-style game, or the mixed test. */}
                  <Link href={`/review?page=${dump.id}`} onClick={() => setMenu(false)} className="flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left hover:bg-chip">
                    <CardsIcon size={15} />
                    {t("Quiz")}
                  </Link>
                  <Link href={`/pursuits/${pursuit.id}/dump/${dump.id}/test`} onClick={() => setMenu(false)} className="flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left hover:bg-chip">
                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                      <path d="M6 3h9l4 4v14H6Z" />
                      <path d="m9 11 1.5 1.5L13 10M9 16.5l1.5 1.5L13 15.5" />
                    </svg>
                    {t("Test")}
                  </Link>
                  <div className="mx-1.5 my-1 h-px bg-border-subtle" />
                </>
              )}
              {note && (
                <button
                  type="button"
                  disabled={pending}
                  onClick={() => {
                    setMenu(false);
                    // The AI reads the page, you pick the topics, then the cards are written.
                    setPicking(true);
                  }}
                  className="block w-full rounded-md px-2.5 py-1.5 text-left hover:bg-chip"
                >
                  {t("Crear tarjetas")}
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  // A styled A4 preview; Export prints it as a PDF.
                  setMenu(false);
                  setExporting(true);
                }}
                className="block w-full rounded-md px-2.5 py-1.5 text-left hover:bg-chip"
              >
                {t("Descargar PDF")}
              </button>
              <button
                type="button"
                onClick={async () => {
                  if (!(await ask.confirm(t("¿Eliminar esta página? No se puede deshacer."), { danger: true }))) return;
                  start(async () => {
                    if (dump) await deleteBrainDump(pursuit.id, dump.id);
                    else if (note) await deleteNote(pursuit.id, note.id);
                    router.push(back);
                  });
                }}
                className="block w-full rounded-md px-2.5 py-1.5 text-left text-red-600 hover:bg-chip"
              >
                {t("Eliminar")}
              </button>
            </div>
          )}
        </div>
      </header>
      {message && <p className="text-sm text-ink-muted">{message}</p>}
      {picking && note && (
        <TopicPicker
          scope={{ pursuitId: pursuit.id, noteId: note.id }}
          kind="cards"
          onClose={() => setPicking(false)}
          onDone={(n) => {
            setMessage(n > 0 ? t("Tarjetas añadidas") : null);
            router.refresh();
          }}
        />
      )}
      {exporting && <ExportPdfDialog title={titles[view].trim()} content={drafts[view]} info={exportInfo} onClose={() => setExporting(false)} />}

      {split ? (
        <SlidePanel
          pursuitId={pursuit.id}
          decks={slides.decks}
          classroomCourseId={slides.classroomCourseId}
          classroomUnit={slides.classroomUnit}
          dumpId={dump?.id}
          request={pdfRequest}
          onClose={() => setSplit(false)}
          onTranscribe={async (image) => {
            const r = await transcribeSlide(pursuit.id, image);
            if (r.error || !r.text) return r.error ?? t("Inténtalo de nuevo");
            // Into the note where the cursor is (the end if it never was in it).
            editorRef.current?.chain().focus().insertContent(textToDoc(r.text).content ?? []).run();
            return null;
          }}
          onAddText={(blocks) => {
            editorRef.current?.chain().focus().insertContent(blocks).run();
          }}
        >
          <div className="lg:pl-6">{body}</div>
        </SlidePanel>
      ) : (
        body
      )}
    </div>
  );
}
