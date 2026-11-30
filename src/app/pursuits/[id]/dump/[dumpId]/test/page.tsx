import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { splitTitle } from "@/lib/text";
import { getT } from "@/lib/i18n/server";
import { PageQuiz } from "./PageQuiz";

// A test on just one page: the topic you wrote today, ready for class.
export default async function PageQuizPage({ params }: { params: Promise<{ id: string; dumpId: string }> }) {
  const session = await auth();
  if (!session?.user?.id) redirect("/");
  const { id, dumpId } = await params;
  const t = await getT();
  const dump = await prisma.brainDump.findFirst({
    where: { id: dumpId, pursuitId: id, pursuit: { OR: [{ ownerId: session.user.id }, { members: { some: { userId: session.user.id } } }] } },
    select: { content: true, pursuit: { select: { title: true } } },
  });
  if (!dump) notFound();
  const title = splitTitle(dump.content).title ?? t("Sin título");
  return (
    <div className="mx-auto flex w-full max-w-[760px] flex-1 flex-col gap-5 px-6 py-8">
      <nav className="text-sm text-ink-faint">
        <Link href={`/pursuits/${id}/dump/${dumpId}`} className="hover:text-ink hover:underline">
          ← {title}
        </Link>
      </nav>
      <h1 className="text-2xl font-extrabold tracking-tight">
        {t("Test")} · {title}
      </h1>
      <PageQuiz pursuitId={id} dumpId={dumpId} />
    </div>
  );
}
