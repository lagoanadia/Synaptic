import { notFound, redirect } from "next/navigation";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { isSlideFile } from "@/lib/slides";
import { folderColor } from "@/lib/covers";
import { PageView } from "../../PageView";
import { pageTerms } from "@/lib/blockData";
import { fillMissingTerms } from "@/lib/autoMap";

// Organizing a long page goes in parts on the AI's free plan (a minute or
// two): the page's server actions may take that long.
export const maxDuration = 300;

export default async function DumpPage({ params }: { params: Promise<{ id: string; dumpId: string }> }) {
  const { id, dumpId } = await params;
  const session = await auth();
  if (!session?.user?.id) redirect("/");

  const dump = await prisma.brainDump.findFirst({
    where: {
      id: dumpId,
      pursuitId: id,
      pursuit: { OR: [{ ownerId: session.user.id }, { members: { some: { userId: session.user.id } } }] },
    },
    include: {
      pursuit: {
        select: {
          id: true,
          title: true,
          cover: true,
          classroomCourseId: true,
          classroomEnabled: true,
          section: { select: { id: true, name: true } },
          attachments: { orderBy: { createdAt: "desc" }, select: { name: true, url: true } },
        },
      },
      section: { select: { name: true, classroomUnit: true } },
      notes: { orderBy: { createdAt: "asc" }, take: 1, select: { id: true, content: true, updatedAt: true, createdAt: true } },
    },
  });
  if (!dump) notFound();
  const note = dump.notes[0] ?? null;
  const p = dump.pursuit;
  // Handwritten version edited after it was organized → ✦ glows.
  const organizedAt = dump.organizedAt ?? note?.createdAt ?? null;
  const stale = !!note && !!organizedAt && dump.updatedAt.getTime() - organizedAt.getTime() > 5000;

  await fillMissingTerms(p.id).catch(() => {});
  const terms = await pageTerms(p.id, dump.sectionId);

  return (
    <PageView
      key={dump.id}
      terms={terms}
      pursuit={{ id: p.id, title: p.title }}
      exportInfo={{ subject: p.title, unit: dump.section?.name ?? null, author: session.user.name ?? null, tint: folderColor(p.id, p.cover) }}
      crumbs={[
        ...(p.section ? [{ label: p.section.name, href: `/pursuits/s/${p.section.id}` }] : []),
        { label: p.title, href: `/pursuits/${p.id}` },
        ...(dump.section ? [{ label: dump.section.name }] : []),
      ]}
      dump={{ id: dump.id, content: dump.content ?? "", updatedAt: dump.updatedAt.toISOString() }}
      stale={stale}
      note={note && { id: note.id, content: note.content, updatedAt: note.updatedAt.toISOString() }}
      slides={{
        decks: p.attachments.filter((a) => isSlideFile(a.url)),
        classroomCourseId: p.classroomEnabled ? p.classroomCourseId : null,
        classroomUnit: dump.section?.classroomUnit ?? null,
      }}
    />
  );
}
