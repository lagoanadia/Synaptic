import Link from "next/link";
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { accessiblePursuits } from "@/lib/reviewData";
import { getT } from "@/lib/i18n/server";

const DAY = 86400000;

// "Mis fallos": one card per subject with every question you got wrong as
// a dot — red = still wrong, amber = right once since, green = corrected
// (right twice; it leaves the exam and fades away after a few days). The
// aim is to empty it.
export default async function MissesPage() {
  const session = await auth();
  if (!session?.user?.id) redirect("/");
  const userId = session.user.id;
  const t = await getT();
  const recent = new Date(new Date().getTime() - 5 * DAY);
  const [misses, folders] = await Promise.all([
    prisma.quizMiss.findMany({ where: { userId, OR: [{ streak: { lt: 2 } }, { updatedAt: { gte: recent } }] }, orderBy: { createdAt: "asc" }, select: { pursuitId: true, streak: true } }),
    prisma.pursuit.findMany({ where: accessiblePursuits(userId), select: { id: true, title: true } }),
  ]);
  const subjects = folders
    .map((f) => ({ ...f, dots: misses.filter((m) => m.pursuitId === f.id).map((m) => m.streak) }))
    .filter((f) => f.dots.length > 0)
    .sort((a, b) => b.dots.filter((s) => s < 2).length - a.dots.filter((s) => s < 2).length);

  return (
    <div className="mx-auto flex w-full max-w-[1100px] flex-1 flex-col gap-5 px-6 py-8 sm:px-12">
      <div>
        <Link href="/review/map" className="text-sm text-ink-faint hover:text-ink hover:underline">
          {t("Repasar")}
        </Link>
        <h1 className="mt-1 text-3xl font-extrabold tracking-tight">{t("Mis fallos")}</h1>
      </div>
      {subjects.length === 0 ? (
        <p className="text-ink-muted">{t("Aún no hay fallos: los que tengas en Repasar aparecerán aquí para corregirlos.")}</p>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {subjects.map((s) => {
            const left = s.dots.filter((d) => d < 2).length;
            const dots = [...s.dots].sort((a, b) => a - b);
            return (
              <section key={s.id} className={`flex flex-col gap-3 rounded-2xl px-5 py-4 shadow-[0_0_0_1px_rgba(15,15,15,.06),0_2px_6px_rgba(15,15,15,.04),0_14px_30px_-18px_rgba(15,15,15,.22)] ${left ? "bg-white dark:bg-[#202020]" : "bg-[#f4fbf7] dark:bg-[#1c2a22]"}`}>
                <div className="flex items-center">
                  <h2 className="flex-1 text-base font-extrabold">{s.title}</h2>
                  {left ? <span className="font-extrabold text-[#e16259]">{left}</span> : <span className="font-extrabold text-[#1baf7a]">0 ✓</span>}
                </div>
                <div className="flex flex-wrap gap-1" aria-hidden>
                  {dots.map((d, k) => (
                    <i key={k} className="size-3.5 rounded-full" style={{ background: d >= 2 ? "#1baf7a" : d === 1 ? "#f5b82e" : "#e16259" }} />
                  ))}
                </div>
                {left ? (
                  <Link href={`/review?fallos=${s.id}`} className="self-start rounded-full bg-[#e16259] px-4 py-2 text-sm font-bold text-white hover:brightness-95">
                    ▶ {t("Examen de fallos")}
                  </Link>
                ) : (
                  <span className="text-sm text-ink-muted">{t("Sin fallos pendientes 🎉")}</span>
                )}
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}
