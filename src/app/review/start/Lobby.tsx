"use client";

import Link, { useLinkStatus } from "next/link";
import { useEffect, useState } from "react";
import { useT } from "@/app/LangProvider";
import { ClockIcon } from "../QuizIcons";

const KEY = "quiz-timed";

export function Lobby({ title, tag, chips, more, color, game }: { title: string; tag: string | null; chips: string[]; more: boolean; color: string; game: string }) {
  const t = useT();
  const [timed, setTimed] = useState(true);
  // The last choice, remembered on this device.
  useEffect(() => {
    try {
      if (localStorage.getItem(KEY) === "0") setTimed(false); // eslint-disable-line react-hooks/set-state-in-effect
    } catch {}
  }, []);
  const choose = (v: boolean) => {
    setTimed(v);
    try {
      localStorage.setItem(KEY, v ? "1" : "0");
    } catch {}
  };
  const option = (on: boolean) => `flex flex-col gap-1 rounded-2xl px-4 py-3.5 text-left transition ${on ? "bg-[var(--soft)] shadow-[0_0_0_2.5px_var(--c)]" : "shadow-[0_0_0_1.5px_#e3e1dc] hover:shadow-[0_0_0_1.5px_#c9c7c1]"}`;
  return (
    <div className="flex flex-1 items-start justify-center pt-4 sm:pt-10">
      <div
        className="w-full max-w-[560px] rounded-[22px] bg-[#fff] px-6 pt-7 pb-6 text-center text-[#37352f] shadow-[0_6px_0_rgba(0,0,0,.16)] sm:px-9"
        style={{ "--c": color, "--soft": `color-mix(in srgb, ${color} 10%, #fff)` } as React.CSSProperties}
      >
        {tag && <span className="inline-block rounded-full bg-[var(--soft)] px-3 py-1.5 text-[13px] font-bold text-[var(--c)]">{tag}</span>}
        <h1 className="mt-3 mb-2 text-[32px] leading-tight font-black tracking-tight text-balance">{title}</h1>
        {chips.length > 0 && (
          <div className="mb-1 flex flex-wrap justify-center gap-1.5">
            {chips.map((c) => (
              <span key={c} className="rounded-full bg-[#eaf2fe] px-2.5 py-1 text-[12.5px] font-bold text-[#2563eb]">
                {c}
              </span>
            ))}
            {more && <span className="rounded-full bg-[#eaf2fe] px-2.5 py-1 text-[12.5px] font-bold text-[#2563eb]">…</span>}
          </div>
        )}
        <div className="mt-5 mb-5 grid grid-cols-2 gap-2.5">
          <button type="button" onClick={() => choose(true)} aria-pressed={timed} className={option(timed)}>
            <span className={`flex items-center gap-2 text-base font-extrabold ${timed ? "text-[var(--c)]" : "text-[#9b9a97]"}`}>
              <ClockIcon /> <span className="text-[#37352f]">{t("Con tiempo")}</span>
            </span>
            <span className="text-[13px] font-semibold text-[#787774]">{t("Como el Kahoot de clase")}</span>
          </button>
          <button type="button" onClick={() => choose(false)} aria-pressed={!timed} className={option(!timed)}>
            <span className="flex items-center gap-2 text-base font-extrabold">
              <span className="text-xl leading-none">🧘</span> {t("Sin prisa")}
            </span>
            <span className="text-[13px] font-semibold text-[#787774]">{t("Piensa lo que necesites")}</span>
          </button>
        </div>
        <Link href={`${game}&timer=${timed ? "1" : "0"}`} className="relative flex w-full items-center justify-center rounded-full bg-[var(--c)] py-4 text-xl font-black text-white shadow-[inset_0_-5px_0_rgba(0,0,0,.18)] hover:brightness-105">
          {t("¡Empezar!")}
          <Busy />
        </Link>
      </div>
    </div>
  );
}

// The questions take a moment to write: say so.
function Busy() {
  const { pending } = useLinkStatus();
  return pending ? <span aria-hidden className="absolute right-5 size-5 animate-spin rounded-full border-2 border-white/40 border-t-white" /> : null;
}
