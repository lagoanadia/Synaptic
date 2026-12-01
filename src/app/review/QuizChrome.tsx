import Link from "next/link";
import { getT } from "@/lib/i18n/server";
import { Wardrobe } from "./Wardrobe";
import { TargetIcon } from "./QuizIcons";

// The Quiz section's page: the game's dark dotted board (bg: the
// subject's colour, kept for callers but no longer painted), and on
// top ← back, where you are, the Examen button and your avatar.
export async function QuizPage({ back, crumbs, children }: { bg?: string; back?: string; crumbs?: { label: string; href?: string }[]; children: React.ReactNode }) {
  const t = await getT();
  return (
    <div
      className="flex min-h-full w-full flex-1 flex-col text-white"
      style={{ backgroundColor: "#18181b", backgroundImage: "radial-gradient(rgba(255,255,255,.07) 1px, transparent 1.3px)", backgroundSize: "22px 22px" }}
    >
      <div className="relative mx-auto flex w-full max-w-[1240px] flex-1 flex-col px-4 pt-5 pb-10 sm:px-10">
        <header className="mb-5 flex items-center gap-2.5">
          {back && (
            <Link href={back} aria-label={t("Volver")} title={t("Volver")} className="grid size-9 shrink-0 place-items-center rounded-full bg-white/10 text-lg font-extrabold hover:bg-white/20">
              ←
            </Link>
          )}
          {crumbs && crumbs.length > 0 && (
            <nav className="flex min-w-0 items-center gap-1.5 truncate rounded-full bg-white/10 px-3.5 py-1.5 text-[13.5px] font-bold">
              {crumbs.map((c, i) => (
                <span key={i} className="flex items-center gap-1.5">
                  {i > 0 && <span className="opacity-60">›</span>}
                  {c.href ? (
                    <Link href={c.href} className="opacity-70 hover:underline hover:opacity-100">
                      {c.label}
                    </Link>
                  ) : (
                    <span>{c.label}</span>
                  )}
                </span>
              ))}
            </nav>
          )}
          <span className="flex-1" />
          <Link href="/review/map" className="flex shrink-0 items-center gap-2 rounded-full bg-[#fff] py-1.5 pr-4 pl-1.5 text-sm font-extrabold text-[#e03e3e] shadow-[0_4px_0_rgba(0,0,0,.18)] hover:brightness-95">
            <span className="grid size-6 place-items-center rounded-full bg-[#e03e3e]">
              <TargetIcon size={15} />
            </span>
            {t("Examen")}
          </Link>
          <Wardrobe pop />
        </header>
        {children}
      </div>
    </div>
  );
}
