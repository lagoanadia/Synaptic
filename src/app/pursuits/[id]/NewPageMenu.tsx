"use client";
import { isStaleDeploy, reloadForUpdate } from "@/lib/staleDeploy";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useT } from "@/app/LangProvider";
import { importPdfPage, transcribeSlide } from "./actions";

// "+ Página": write a note yourself, or import a PDF that the AI turns into
// notes (and its key concepts into the map) for you.
export function NewPageMenu({ pursuitId, sectionId, className = "" }: { pursuitId: string; sectionId: string | null; className?: string }) {
  const t = useT();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  // Drawn fixed on screen under the button: the board's column clips anything
  // that overflows it.
  const [at, setAt] = useState<{ top: number; left: number } | null>(null);
  const [step, setStep] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const file = useRef<HTMLInputElement>(null);
  const newHref = `/pursuits/${pursuitId}/dump/new${sectionId ? `?section=${sectionId}` : ""}`;

  async function importPdf(f: File) {
    setError(null);
    try {
      setStep(t("Leyendo el PDF…"));
      const { pdfToText } = await import("@/lib/pdfText");
      let text = await pdfToText(f, 40000);
      // A scanned PDF has no text: read its first pages as images.
      if (text.replace(/\[p\d+\]/g, "").trim().length < 200) {
        const { pdfToImagePages } = await import("@/lib/pdfToImages");
        const pages = (await pdfToImagePages(f)).slice(0, 8);
        const parts: string[] = [];
        for (const [i, blob] of pages.entries()) {
          setStep(t("Leyendo la página {0} de {1}…", { 0: i + 1, 1: pages.length }));
          const url = await new Promise<string>((res) => {
            const r = new FileReader();
            r.onload = () => res(String(r.result));
            r.readAsDataURL(blob);
          });
          const out = await transcribeSlide(pursuitId, url);
          if (out.text) parts.push(out.text);
        }
        text = parts.join("\n\n");
      }
      setStep(t("Pasándolo a apuntes y sacando los conceptos clave…"));
      const r = await importPdfPage(pursuitId, sectionId, f.name, text);
      if (r.dumpId) return router.push(`/pursuits/${pursuitId}/dump/${r.dumpId}`);
      setError(r.error ?? t("Inténtalo de nuevo"));
    } catch (err) {
      // Synaptic was updated while the page was open: reload, then try again.
      if (isStaleDeploy(err)) {
        setError(t("Synaptic se acaba de actualizar: recargando la página…"));
        if (reloadForUpdate()) return;
      }
      setError(t("No he podido leer ese PDF"));
    }
    setStep(null);
  }

  return (
    <span className="relative">
      <button
        type="button"
        onClick={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          setAt({ top: r.bottom + 4, left: Math.min(r.left, window.innerWidth - 272) });
          setOpen((o) => !o);
        }}
        aria-expanded={open}
        className={className}
      >
        {t("+ Página")}
      </button>
      <input
        ref={file}
        type="file"
        accept="application/pdf"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f) void importPdf(f);
        }}
      />
      {(open || step || error) && (
        <>
          {!step && <button type="button" aria-label={t("Cerrar")} className="fixed inset-0 z-40 cursor-default" onClick={() => { setOpen(false); setError(null); }} />}
          <div style={at ?? undefined} className="fixed z-50 w-64 rounded-xl bg-white p-1.5 shadow-[0_0_0_1px_rgba(15,15,15,.06),0_12px_30px_rgba(15,15,15,.2)]">
            {step ? (
              <div className="flex items-center gap-2.5 px-2 py-3 text-[13px] text-ink-muted">
                <span className="block size-4 shrink-0 animate-spin rounded-full border-2 border-ink/15 border-t-ink/70" />
                {step}
              </div>
            ) : (
              <>
                <button type="button" onClick={() => router.push(newHref)} className="flex w-full items-start gap-3 rounded-lg px-2.5 py-2 text-left hover:bg-chip">
                  <span className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-lg bg-chip text-base">✎</span>
                  <span className="flex flex-col">
                    <span className="text-sm font-medium text-ink">{t("Escribir una nota")}</span>
                    <span className="text-xs text-ink-faint">{t("Una página en blanco")}</span>
                  </span>
                </button>
                <button type="button" onClick={() => file.current?.click()} className="flex w-full items-start gap-3 rounded-lg px-2.5 py-2 text-left hover:bg-chip">
                  <span className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-lg bg-chip text-[10px] font-bold">PDF</span>
                  <span className="flex flex-col">
                    <span className="text-sm font-medium text-ink">{t("Importar PDF")}</span>
                    <span className="text-xs text-ink-faint">{t("La IA lo pasa a apuntes y saca los conceptos clave")}</span>
                  </span>
                </button>
                {error && <p className="px-2.5 pt-1 pb-1.5 text-xs text-red-500">{error}</p>}
              </>
            )}
          </div>
        </>
      )}
    </span>
  );
}
