import { prisma } from "@/lib/prisma";
import { accessiblePursuits } from "@/lib/reviewData";
import { subjectColor } from "@/lib/quizColors";

// The subjects the Quiz shows (School-type notebooks), in the same order
// everywhere, so each keeps its colour.
export async function quizFolders(userId: string) {
  const rows = await prisma.pursuit.findMany({
    where: { AND: [accessiblePursuits(userId), { loose: false }, { section: { study: true, OR: [{ kind: "study" }, { kind: null }] } }] },
    orderBy: [{ section: { order: "asc" } }, { createdAt: "asc" }],
    select: { id: true, title: true },
  });
  return rows.map((r, i) => ({ ...r, color: subjectColor(i) }));
}

// "?a=1&b=2" with only the params that are set.
export const qs = (p: Record<string, string | null | undefined>) => {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(p)) if (v) q.set(k, v);
  return q.toString();
};
