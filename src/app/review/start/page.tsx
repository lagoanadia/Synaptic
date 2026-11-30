import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { splitTitle } from "@/lib/text";
import { accessiblePursuits } from "@/lib/reviewData";
import { HOME_BG, unitShort } from "@/lib/quizColors";
import { getT } from "@/lib/i18n/server";
import { QuizPage } from "../QuizChrome";
import { quizFolders, qs } from "../quizData";
import { Lobby } from "./Lobby";

type P = { page?: string; pursuit?: string; unit?: string; practice?: string; fallos?: string; topic?: string; concepts?: string; back?: string };

// Before the first question: where you are, what it's about, and with or
// without the clock. Nothing runs until "¡Empezar!".
export default async function QuizStartPage({ searchParams }: { searchParams: Promise<P> }) {
  const session = await auth();
  if (!session?.user?.id) redirect("/");
  const userId = session.user.id;
  const p = await searchParams;
  const t = await getT();
  const back = p.back?.startsWith("/") && !p.back.startsWith("//") ? p.back : "/review";
  const folders = await quizFolders(userId);
  const unitName = async (id?: string | null) => (id ? ((await prisma.pursuitContentSection.findFirst({ where: { id }, select: { name: true } }))?.name ?? null) : null);

  let subjectId: string | null = p.pursuit ?? p.fallos ?? null;
  let title = t("Mezcla");
  let tag: string | null = null;
  let chips: string[] = [];

  if (p.page) {
    const dump = await prisma.brainDump.findFirst({ where: { id: p.page, pursuit: accessiblePursuits(userId) }, select: { content: true, pursuitId: true, sectionId: true } });
    if (!dump) redirect(back);
    subjectId = dump.pursuitId;
    const { title: pageTitle, body } = splitTitle(dump.content ?? "");
    title = pageTitle ?? t("Esta página");
    const u = await unitName(dump.sectionId);
    tag = u ? unitShort(u).code : null;
    // Its headings, as what it's about.
    chips = body.split("\n").filter((l) => /^#{1,3}\s/.test(l)).map((l) => l.replace(/^#+\s*/, "").trim()).filter(Boolean);
  } else if (p.fallos) {
    title = p.topic ?? t("Tus fallos");
    tag = t("Zona de práctica");
  } else if (p.concepts) {
    const ids = p.concepts.split(",").filter(Boolean).slice(0, 40);
    const cs = await prisma.concept.findMany({ where: { id: { in: ids }, map: { pursuit: accessiblePursuits(userId) } }, select: { title: true, map: { select: { pursuitId: true } } } });
    subjectId = cs[0]?.map.pursuitId ?? null;
    title = t("Lo que se te olvida");
    chips = cs.map((c) => c.title);
  } else if (p.pursuit && p.unit) {
    const u = await prisma.pursuitContentSection.findFirst({ where: { id: p.unit, pursuitId: p.pursuit }, select: { name: true, brainDumps: { orderBy: { sectionOrder: "asc" }, take: 20, select: { content: true } } } });
    const s = unitShort(u?.name ?? "");
    title = s.rest || s.code;
    tag = s.rest ? s.code : null;
    chips = (u?.brainDumps ?? []).map((d) => splitTitle(d.content ?? "").title ?? "").filter(Boolean);
  } else if (p.pursuit) {
    title = t("Toda la asignatura");
    chips = (await prisma.pursuitContentSection.findMany({ where: { pursuitId: p.pursuit, offMap: false }, orderBy: { order: "asc" }, select: { name: true } })).map((u) => unitShort(u.name).code);
  }

  const folder = folders.find((f) => f.id === subjectId) ?? null;
  const game = `/review?${qs({ page: p.page, pursuit: p.pursuit, unit: p.unit, practice: p.practice, fallos: p.fallos, topic: p.topic, concepts: p.concepts, back })}`;
  const crumbs = [{ label: "Quiz", href: "/review" }, ...(folder ? [{ label: folder.title, href: `/review/s/${folder.id}` }] : []), ...(tag ? [{ label: tag }] : []), { label: title }];

  return (
    <QuizPage bg={folder?.color ?? HOME_BG} back={back} crumbs={crumbs}>
      <Lobby title={title} tag={[folder?.title, tag].filter(Boolean).join(" · ") || null} chips={chips.slice(0, 8)} more={chips.length > 8} color={folder?.color ?? HOME_BG} game={game} />
    </QuizPage>
  );
}
