"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { useT } from "@/app/LangProvider";

// A picture you click (or its magnifier on hover) to open full size on a dark screen,
// scrollable, so a screenshot with small text can be read. Click the picture
// there to switch between fitting the window and its real size; Esc closes.
export function ZoomImage({ src, className = "" }: { src: string; className?: string }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const [full, setFull] = useState(false);
  useEffect(() => {
    if (!open) return;
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [open]);
  return (
    <span className="group relative inline-block max-w-full align-top">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={src}
        alt=""
        onClick={() => {
          setFull(false);
          setOpen(true);
        }}
        className={`max-w-full cursor-zoom-in ${className}`}
      />
      <button
        type="button"
        contentEditable={false}
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => {
          setFull(false);
          setOpen(true);
        }}
        title={t("Ampliar")}
        aria-label={t("Ampliar")}
        className="absolute top-2 right-2 grid size-8 place-items-center rounded-full bg-black/60 text-white opacity-0 transition-opacity group-hover:opacity-100 focus-visible:opacity-100"
      >
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <circle cx="11" cy="11" r="6.5" />
          <path d="m20 20-4.2-4.2M11 8v6M8 11h6" />
        </svg>
      </button>
      {open &&
        createPortal(
          <div className="fixed inset-0 z-[90] overflow-auto bg-black/85" onClick={() => setOpen(false)} role="dialog" aria-label={t("Ampliar")}>
            <div className="grid min-h-full min-w-full place-items-center p-4">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={src}
                alt=""
                onClick={(e) => {
                  e.stopPropagation();
                  setFull((f) => !f);
                }}
                className={`rounded-md bg-white ${full ? "max-w-none cursor-zoom-out" : "max-h-[calc(100vh-2rem)] max-w-full cursor-zoom-in object-contain"}`}
              />
            </div>
          </div>,
          document.body,
        )}
    </span>
  );
}
