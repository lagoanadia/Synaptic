"use client";

import Link from "next/link";
import { useOptimistic, useState, useTransition } from "react";
import { useT } from "@/app/LangProvider";
import { setQuizHidden } from "./actions";
import { Deck, ShuffleIcon } from "./QuizIcons";

type D = { id: string; title: string; code: string; back: string; front: string; ink: string; hidden: boolean };

// The subjects' decks. The pencil turns on editing: ✕ hides a subject
// from here, and the hidden ones show faded with + to bring them back.
export function QuizDecks({ decks }: { decks: D[] }) {
  const t = useT();
  const [editing, setEditing] = useState(false);
  const [, start] = useTransition();
  const [shown, flip] = useOptimistic(decks, (ds, { id, hidden }: { id: string; hidden: boolean }) => ds.map((d) => (d.id === id ? { ...d, hidden } : d)));
  const toggle = (id: string, hidden: boolean) =>
    start(async () => {
      flip({ id, hidden });
      await setQuizHidden(id, hidden);
    });
  const list = editing ? shown : shown.filter((d) => !d.hidden);
  const anyHidden = shown.some((d) => d.hidden);

  return (
    <>
      <button
        type="button"
        onClick={() => setEditing((e) => !e)}
        aria-pressed={editing}
        title={editing ? t("Listo") : t("Elegir asignaturas")}
        aria-label={editing ? t("Listo") : t("Elegir asignaturas")}
        className={`absolute top-[86px] right-4 flex h-10 items-center gap-2 rounded-full px-3 text-sm font-extrabold shadow-[0_4px_0_rgba(0,0,0,.18)] sm:right-10 ${editing ? "bg-[#18181b] pr-4 text-white" : "bg-[#fff] text-[#37352f] hover:brightness-95"}`}
      >
        {editing ? (
          <>✓ {t("Listo")}</>
        ) : (
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="M4 20h4L19 9l-4-4L4 16v4ZM13.5 6.5l4 4" />
          </svg>
        )}
      </button>
      {editing && <p className="-mt-4 mb-6 text-[15px] font-bold text-white/85">{anyHidden ? t("Toca ✕ para quitar una asignatura y + para volver a ponerla.") : t("Toca ✕ para quitar una asignatura.")}</p>}
      <div className="grid grid-cols-2 gap-x-6 gap-y-10 sm:grid-cols-3 lg:gap-x-12">
        {list.map((d) => {
          const deck = (
            <>
              <span className="origin-top-left scale-90 sm:scale-110">
                <Deck back={d.back} front={d.front} label={<b className="font-black" style={{ color: d.ink }}>{d.code}</b>} />
              </span>
              <b className="text-lg leading-tight font-black sm:mt-3">{d.title}</b>
            </>
          );
          return editing ? (
            <button key={d.id} type="button" onClick={() => toggle(d.id, !d.hidden)} className={`relative flex flex-col items-start gap-3 text-left transition ${d.hidden ? "opacity-40 grayscale-[.6] hover:opacity-60" : "animate-[wiggle_.5s_ease-in-out_infinite_alternate]"}`} aria-label={d.hidden ? t("Volver a poner {0}", { 0: d.title }) : t("Quitar {0}", { 0: d.title })}>
              {deck}
              <span className={`absolute -top-2 left-1 grid size-8 place-items-center rounded-full text-lg font-black shadow-[0_3px_0_rgba(0,0,0,.2)] ${d.hidden ? "bg-[#1baf7a] text-white" : "bg-[#fff] text-[#e03e3e]"}`} aria-hidden>
                {d.hidden ? "+" : "✕"}
              </span>
            </button>
          ) : (
            <Link key={d.id} href={`/review/s/${d.id}`} className="group flex flex-col items-start gap-3">
              {deck}
            </Link>
          );
        })}
        {!editing && (
          <Link href="/review/start?practice=1&back=/review" className="group flex flex-col items-start gap-3">
            <span className="origin-top-left scale-90 sm:scale-110">
              <Deck back="#ff4fa3" front="#fff" label={<span className="grid w-full place-items-center pb-8"><ShuffleIcon /></span>} />
            </span>
            <span className="sm:mt-3">
              <b className="block text-lg leading-tight font-black">{t("Mezcla")}</b>
              <span className="text-[13px] font-semibold text-white/80">{t("de todo un poco")}</span>
            </span>
          </Link>
        )}
      </div>
    </>
  );
}
