import { after } from "next/server";
import { pruneMaps } from "@/lib/autoMap";
import { notFound, redirect } from "next/navigation";
import Link from "next/link";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { splitTitle } from "@/lib/text";
import { folderMap } from "@/lib/blockData";
import { markOf } from "@/lib/calmMap";
import { blockColors, unitShort } from "@/lib/quizColors";
import { getT } from "@/lib/i18n/server";
import { QuizPage } from "../../QuizChrome";
import { RobotIcon } from "../../QuizIcons";
import { quizFolders, qs } from "../../quizData";
import { SubjectBlocks, type QuizUnit } from "./SubjectBlocks";

// One subject in the Quiz: its units as colourful blocks. The one you're
// on (the latest one written in) is big and shows its topics; tap a
// topic to be quizzed on just it. Tap a small block and it opens in place.
export default async function QuizSubjectPage({ params }: { params: Promise<{ pursuitId: string }> }) {
  const session = await auth();
  if (!session?.user?.id) redirect("/");
  const userId = session.user.id;
  const { pursuitId } = await params;
  const t = await getT();
  const folder = (await quizFolders(userId)).find((f) => f.id === pursuitId);
  if (!folder) notFound();
  const [sections, clusters, misses] = await Promise.all([
    prisma.pursuitContentSection.findMany({
      where: { pursuitId, offMap: false },
      orderBy: { order: "asc" },
      select: { id: true, name: true, brainDumps: { orderBy: { sectionOrder: "asc" }, take: 40, select: { id: true, content: true, updatedAt: true } } },
    }),
    folderMap(pursuitId, folder.color),
    prisma.quizMiss.findMany({ where: { userId, pursuitId, streak: { lt: 2 } }, select: { key: true } }),
  ]);
  const now = new Date().getTime();
  const colors = blockColors(folder.color);
  const units: QuizUnit[] = sections.map((s, i) => {
    const cluster = clusters.find((c) => c.id === s.id);
    const marks = cluster?.nodes.map((n) => markOf(n, now)) ?? [];
    return {
      id: s.id,
      ...unitShort(s.name),
      color: colors[i % colors.length],
      mastered: marks.length > 0 && marks.every((m) => m === "k"),
      // "Elijo yo": the unit's map in the test view (pick a concept there).
      choose: cluster?.nodes[0]?.href.split("?")[0] ?? null,
      pages: s.brainDumps
        .map((d) => ({ id: d.id, title: splitTitle(d.content ?? "").title ?? (d.content ?? "").trim().split("\n")[0].slice(0, 60), miss: misses.some((m) => m.key.startsWith(`${d.id}-`)) }))
        .filter((p) => p.title),
      latest: Math.max(0, ...s.brainDumps.map((d) => d.updatedAt.getTime())),
    };
  });
  const withPages = units.filter((u) => u.pages.length);
  const featured = withPages.length ? withPages.reduce((a, b) => (b.latest > a.latest ? b : a)).id : (units[0]?.id ?? null);
  const back = `/review/s/${pursuitId}`;
  // Maps made before the concept criteria: cleaned once, in the background.
  after(() => pruneMaps(userId, [pursuitId]).catch(() => {}));

  return (
    <QuizPage bg={folder.color} back="/review" crumbs={[{ label: "Quiz", href: "/review" }, { label: folder.title }]}>
      <div className="mb-6 flex flex-wrap items-center gap-4">
        <h1 className="flex-1 text-[34px] leading-tight font-black tracking-tight sm:text-[40px]">{folder.title}</h1>
        <Link href={`/review/practica/${pursuitId}`} className="flex items-center gap-2.5 rounded-full bg-[#fff] py-1.5 pr-1.5 pl-3 text-[#37352f] shadow-[0_4px_0_rgba(0,0,0,.16)] hover:brightness-97">
          <span className="text-xl leading-none">💪</span>
          <b className="text-sm">{t("Zona de práctica")}</b>
          <span className="rounded-full bg-[#e03e3e] px-3.5 py-2 text-[13px] font-extrabold text-white shadow-[inset_0_-3px_0_rgba(0,0,0,.18)]">{t("Entrenar")}</span>
        </Link>
      </div>
      {units.length === 0 ? (
        <p className="text-lg font-semibold text-white/85">{t("Esta carpeta no tiene unidades")}</p>
      ) : (
        <SubjectBlocks units={units} featured={featured} pursuitId={pursuitId} back={back} />
      )}
      <div className="mt-8 flex flex-wrap justify-center gap-3">
        <Link href={`/review/start?${qs({ pursuit: pursuitId, practice: "1", back })}`} className="flex items-center gap-2 rounded-full bg-[#fff] px-5 py-3 text-[15px] font-extrabold text-[#37352f] shadow-[0_4px_0_rgba(0,0,0,.16)] hover:brightness-97">
          <RobotIcon size={22} /> {t("Toda la asignatura")}
        </Link>
      </div>
    </QuizPage>
  );
}
