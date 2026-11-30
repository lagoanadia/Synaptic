import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { folderMap } from "@/lib/blockData";
import { markOf } from "@/lib/calmMap";
import { BLOCKS } from "@/lib/quizColors";
import type { LearnItem } from "@/lib/learn";
import { getT } from "@/lib/i18n/server";
import { QuizPage } from "../../QuizChrome";
import { DumbbellIcon, PlayIcon } from "../../QuizIcons";
import { quizFolders, qs } from "../../quizData";

const DAY = 86400000;
const RED = "#e03e3e";
const dotColor = (streak: number) => (streak >= 2 ? "#1baf7a" : streak === 1 ? "#f5b82e" : RED);
const card = "rounded-[22px] bg-[#fff] text-[#37352f] shadow-[0_6px_0_rgba(0,0,0,.16)]";

// Zona de práctica, like Duolingo's: train what you got wrong in this
// subject until it's green, what you're forgetting, or a quick random
// round. Below, every mistake by topic, with its answer to look at first.
export default async function PracticePage({ params }: { params: Promise<{ pursuitId: string }> }) {
  const session = await auth();
  if (!session?.user?.id) redirect("/");
  const userId = session.user.id;
  const { pursuitId } = await params;
  const t = await getT();
  const folder = (await quizFolders(userId)).find((f) => f.id === pursuitId);
  if (!folder) notFound();
  const recent = new Date(new Date().getTime() - 5 * DAY);
  const [misses, clusters] = await Promise.all([
    prisma.quizMiss.findMany({ where: { userId, pursuitId, OR: [{ streak: { lt: 2 } }, { updatedAt: { gte: recent } }] }, orderBy: [{ misses: "desc" }, { updatedAt: "desc" }], take: 120, select: { key: true, streak: true, item: true } }),
    folderMap(pursuitId, folder.color),
  ]);
  const now = new Date().getTime();
  const fading = clusters.flatMap((c) => c.nodes).filter((n) => markOf(n, now) === "r").slice(0, 12);
  const open = misses.filter((m) => m.streak < 2);
  const here = `/review/practica/${pursuitId}`;
  const start = (p: Record<string, string>) => `/review/start?${qs({ ...p, back: here })}`;

  // Still-open mistakes by topic (what each question was about).
  const groups = new Map<string, { item: LearnItem; streak: number }[]>();
  for (const m of open) {
    const item = m.item as unknown as LearnItem;
    const topic = item.context && item.context !== t("¿Qué concepto es?") ? item.context : t("Otros");
    groups.set(topic, [...(groups.get(topic) ?? []), { item, streak: m.streak }]);
  }
  const dots = [...misses].sort((a, b) => a.streak - b.streak);

  return (
    <QuizPage bg={RED} back={`/review/s/${pursuitId}`} crumbs={[{ label: "Quiz", href: "/review" }, { label: folder.title, href: `/review/s/${pursuitId}` }, { label: t("Zona de práctica") }]}>
      <h1 className="mb-6 flex items-center gap-3 text-[34px] leading-tight font-black tracking-tight sm:text-[40px]">
        <DumbbellIcon size={46} color="#fff" /> {t("Zona de práctica")}
      </h1>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1.25fr_1fr]">
        {/* Your mistakes, all mixed. */}
        <section className={`${card} flex flex-col items-center justify-center gap-3 px-6 py-8 text-center`}>
          <span className="text-6xl leading-none">{open.length ? "💪" : "🎉"}</span>
          <h2 className="text-2xl font-black">{open.length ? t("Entrenar fallos") : t("Sin fallos pendientes")}</h2>
          <p className="max-w-sm text-[14.5px] font-semibold text-[#787774]">
            {open.length ? t("Tus fallos de {0}, mezclados. Acierta dos veces seguidas y salen de aquí.", { 0: folder.title }) : t("Lo que falles en el Quiz aparecerá aquí para entrenarlo.")}
          </p>
          {dots.length > 0 && (
            <div className="flex max-w-md flex-wrap justify-center gap-1.5" aria-hidden>
              {dots.map((m) => (
                <i key={m.key} className="size-4 rounded-full" style={{ background: dotColor(m.streak) }} />
              ))}
            </div>
          )}
          {dots.length > 0 && (
            <div className="flex gap-4 text-[12.5px] font-bold text-[#9b9a97]">
              <span className="flex items-center gap-1.5"><i className="size-2.5 rounded-full" style={{ background: RED }} />{t("fallada")}</span>
              <span className="flex items-center gap-1.5"><i className="size-2.5 rounded-full bg-[#f5b82e]" />{t("acertada una vez")}</span>
              <span className="flex items-center gap-1.5"><i className="size-2.5 rounded-full bg-[#1baf7a]" />{t("superada")}</span>
            </div>
          )}
          {open.length > 0 && (
            <Link href={start({ fallos: pursuitId })} className="mt-2 flex items-center gap-2 rounded-full bg-[#e03e3e] px-10 py-4 text-lg font-black text-white shadow-[inset_0_-5px_0_rgba(0,0,0,.18)] hover:brightness-105">
              <PlayIcon size={16} /> {t("Entrenar")}
            </Link>
          )}
        </section>

        <div className="flex flex-col gap-4">
          {/* What you're forgetting: concepts gone red on the map. */}
          <Mode
            emoji="🧠"
            title={t("Se te olvida")}
            text={fading.length ? t("Conceptos que hace mucho que no repasas") : t("Ahora mismo no se te olvida nada")}
            href={fading.length ? start({ concepts: fading.map((n) => n.id).join(",") }) : null}
            color="#8b5cf6"
          >
            {fading.length > 0 && (
              <div className="mt-2 flex flex-wrap gap-1.5">
                {fading.slice(0, 5).map((n) => (
                  <span key={n.id} className="rounded-full bg-[#f3eefe] px-2.5 py-1 text-[12px] font-bold text-[#7c3aed]">
                    {n.title}
                  </span>
                ))}
                {fading.length > 5 && <span className="rounded-full bg-[#f3eefe] px-2.5 py-1 text-[12px] font-bold text-[#7c3aed]">…</span>}
              </div>
            )}
          </Mode>
          {/* A short random round of the whole subject. */}
          <Mode emoji="⚡" title={t("Relámpago")} text={t("Un poco de todo, al azar")} href={start({ pursuit: pursuitId, practice: "1" })} color="#f5a524" />
        </div>
      </div>

      {groups.size > 0 && (
        <>
          <h2 className="mt-9 mb-3 text-[15px] font-black tracking-wide uppercase opacity-90">{t("Tus fallos")}</h2>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {[...groups.entries()].map(([topic, list], i) => (
              <section key={topic} className={`${card} overflow-hidden`}>
                <header className="flex items-center gap-3 px-4 pt-3.5 pb-2">
                  <i className="h-7 w-2 rounded-full" style={{ background: BLOCKS[i % BLOCKS.length] }} />
                  <b className="flex-1 truncate text-base">{topic}</b>
                  {topic !== t("Otros") && (
                    <Link href={start({ fallos: pursuitId, topic })} aria-label={t("Entrenar {0}", { 0: topic })} title={t("Entrenar")} className="grid size-9 place-items-center rounded-full bg-[#fdebec] hover:bg-[#fbd9db]">
                      <PlayIcon size={13} color={RED} />
                    </Link>
                  )}
                </header>
                <ul className="flex flex-col px-2 pb-2">
                  {list.slice(0, 8).map(({ item, streak }) => (
                    <li key={item.id}>
                      {/* Tap to see the right answer before training it. */}
                      <details className="group rounded-xl px-2 py-2 hover:bg-[#f7f6f3] open:bg-[#f7f6f3]">
                        <summary className="flex cursor-pointer list-none items-start gap-2.5 text-[14px] leading-snug font-semibold [&::-webkit-details-marker]:hidden">
                          <i className="mt-1.5 size-2.5 shrink-0 rounded-full" style={{ background: dotColor(streak) }} />
                          <span className="line-clamp-2 flex-1 group-open:line-clamp-none">{item.prompt}</span>
                          <span className="shrink-0 text-[12px] font-bold text-[#9b9a97] group-open:hidden">{t("Ver")}</span>
                        </summary>
                        <p className="mt-1.5 ml-5 flex items-start gap-1.5 text-[14px] font-bold text-[#16a34a]">✓ {item.answer}</p>
                      </details>
                    </li>
                  ))}
                  {list.length > 8 && <li className="px-4 py-1 text-[13px] font-bold text-[#9b9a97]">…</li>}
                </ul>
              </section>
            ))}
          </div>
        </>
      )}
    </QuizPage>
  );
}

function Mode({ emoji, title, text, href, color, children }: { emoji: string; title: string; text: string; href: string | null; color: string; children?: React.ReactNode }) {
  const body = (
    <>
      <span className="grid size-14 shrink-0 place-items-center rounded-2xl text-3xl" style={{ background: `color-mix(in srgb, ${color} 16%, #fff)` }}>
        {emoji}
      </span>
      <span className="min-w-0 flex-1">
        <b className="block text-lg font-black">{title}</b>
        <span className="block text-[13.5px] font-semibold text-[#787774]">{text}</span>
        {children}
      </span>
      {href && (
        <span className="grid size-11 shrink-0 place-items-center rounded-full shadow-[inset_0_-3px_0_rgba(0,0,0,.18)]" style={{ background: color }}>
          <PlayIcon size={15} />
        </span>
      )}
    </>
  );
  const cls = `${card} flex flex-1 items-center gap-4 px-5 py-4`;
  return href ? (
    <Link href={href} className={`${cls} transition hover:-translate-y-0.5`}>
      {body}
    </Link>
  ) : (
    <div className={cls}>{body}</div>
  );
}
