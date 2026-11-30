"use client";

import Link from "next/link";
import { useState } from "react";
import { useT } from "@/app/LangProvider";
import { inkOn } from "@/lib/quizColors";
import { HandIcon, PlayIcon, RobotIcon } from "../../QuizIcons";

export type QuizUnit = {
  id: string;
  code: string;
  rest: string;
  color: string;
  mastered: boolean;
  // Its concept map, to pick concepts yourself (null: no map yet).
  choose: string | null;
  pages: { id: string; title: string; miss: boolean }[];
  latest: number;
};

const lift = "shadow-[0_6px_0_rgba(0,0,0,.16)]";

// The units as blocks: the featured one big with its topics; the rest
// small, and one of them open (wide, with its topics) when tapped.
export function SubjectBlocks({ units, featured, pursuitId, back }: { units: QuizUnit[]; featured: string | null; pursuitId: string; back: string }) {
  const t = useT();
  const [open, setOpen] = useState<string | null>(null);
  const unitHref = (u: QuizUnit) => `/review/start?${new URLSearchParams({ pursuit: pursuitId, unit: u.id, practice: "1", back })}`;
  const pageHref = (id: string) => `/review/start?${new URLSearchParams({ page: id, back })}`;
  const order = [...units.filter((u) => u.id === featured), ...units.filter((u) => u.id !== featured)];

  return (
    <div className="grid grid-flow-dense grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
      {order.map((u) => {
        const big = u.id === featured;
        const wide = big || u.id === open;
        const ink = inkOn(u.color);
        const empty = u.pages.length === 0;
        return (
          <section
            key={u.id}
            onClick={wide || empty ? undefined : () => setOpen(u.id)}
            className={`relative flex flex-col overflow-hidden rounded-[22px] ${lift} transition-[box-shadow,transform] ${big ? "col-span-2 min-h-[300px] p-5 lg:row-span-2 lg:min-h-[340px]" : wide ? "col-span-2 min-h-[150px] p-5 shadow-[0_6px_0_rgba(0,0,0,.16),0_0_0_4px_#fff]" : `min-h-[150px] p-4 ${empty ? "opacity-60" : "cursor-pointer hover:-translate-y-0.5"}`}`}
            style={{ background: u.color, color: ink }}
          >
            <span aria-hidden className="pointer-events-none absolute -right-8 -bottom-10 rounded-full bg-white/20" style={{ width: big ? 220 : 130, height: big ? 220 : 130 }} />
            <div className="relative flex items-start gap-2">
              <h2 className={`flex-1 leading-none font-black tracking-tight ${big ? "text-5xl" : wide ? "text-4xl" : "text-[26px]"}`}>{u.code}</h2>
              {u.mastered && (
                <span title={t("Dominada")} className="grid size-7 shrink-0 place-items-center rounded-full bg-[#ffd23f] text-sm text-[#18181b] shadow-[0_0_0_2px_#fff]">
                  ★
                </span>
              )}
              {big && <span className="shrink-0 rounded-full bg-[#18181b] px-3 py-1.5 text-[12.5px] font-bold text-white">{t("estás aquí")}</span>}
              {!big && wide && (
                <button type="button" onClick={() => setOpen(null)} aria-label={t("Cerrar")} className="grid size-7 shrink-0 place-items-center rounded-full bg-black/15 text-sm font-bold hover:bg-black/25">
                  ✕
                </button>
              )}
            </div>
            {u.rest && <p className={`relative mt-1 font-extrabold opacity-95 ${big ? "text-xl" : wide ? "text-base" : "text-sm"}`}>{u.rest}</p>}
            {wide ? (
              <div className={`relative mt-4 flex flex-wrap gap-2 ${big ? "" : "pr-28"}`}>
                {u.pages.map((p) => (
                  <Link key={p.id} href={pageHref(p.id)} className="flex items-center gap-1.5 rounded-full bg-[#fff]/95 py-1.5 pr-1.5 pl-3 text-[13.5px] font-bold text-[#18181b] hover:bg-[#fff]">
                    {p.miss && <i className="size-2 rounded-full bg-[#e03e3e]" title={t("Tienes fallos aquí")} />}
                    {p.title}
                    <span className="grid size-5 place-items-center rounded-full" style={{ background: ink === "#fff" ? u.color : "#18181b" }}>
                      <PlayIcon size={9} />
                    </span>
                  </Link>
                ))}
                {empty && <span className="text-sm font-semibold opacity-80">{t("Aún no hay apuntes")}</span>}
              </div>
            ) : (
              <div className="relative mt-2.5 flex flex-wrap gap-1" aria-hidden>
                {u.pages.slice(0, 12).map((p) => (
                  <i key={p.id} className="size-2.5 rounded-full" style={{ background: p.miss ? "#e03e3e" : ink === "#fff" ? "rgba(255,255,255,.75)" : "rgba(24,24,27,.35)" }} />
                ))}
              </div>
            )}
            <span className="flex-1" />
            {!empty &&
              (wide ? (
                <div className="relative mt-4 flex flex-wrap justify-end gap-2" onClick={(e) => e.stopPropagation()}>
                  {u.choose && (
                    <Link href={u.choose} className="flex items-center gap-1.5 rounded-full bg-[#fff] px-3.5 py-2 text-sm font-extrabold text-[#18181b] shadow-[0_4px_0_rgba(0,0,0,.15)] hover:brightness-97">
                      <HandIcon size={20} /> {t("Elijo yo")}
                    </Link>
                  )}
                  <Link href={unitHref(u)} className="flex items-center gap-1.5 rounded-full bg-[#fff] px-4 py-2 text-sm font-extrabold text-[#18181b] shadow-[0_4px_0_rgba(0,0,0,.15)] hover:brightness-97">
                    <RobotIcon size={20} /> {t("Toda")}
                  </Link>
                </div>
              ) : (
                <Link
                  href={unitHref(u)}
                  onClick={(e) => e.stopPropagation()}
                  aria-label={t("Jugar {0}", { 0: u.code })}
                  className="relative mt-3 grid size-10 place-items-center self-end rounded-full bg-[#fff] shadow-[0_4px_0_rgba(0,0,0,.15)] hover:scale-105"
                >
                  <PlayIcon size={14} color={ink === "#fff" ? u.color : "#b38600"} />
                </Link>
              ))}
          </section>
        );
      })}
    </div>
  );
}
