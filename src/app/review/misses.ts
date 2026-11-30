"use server";

import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import type { LearnItem } from "@/lib/learn";

// "Mis fallos": at the end of every Repasar round, what you got wrong is
// kept (or put back to red), and what you got right that was there moves
// one step towards corrected (2 right in a row).
export async function recordRound(results: { item: LearnItem; missed: boolean }[]) {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId || !results.length) return;
  const keys = results.map((r) => r.item.id).slice(0, 60);
  const existing = new Map((await prisma.quizMiss.findMany({ where: { userId, key: { in: keys } }, select: { key: true, streak: true } })).map((m) => [m.key, m]));
  await prisma.$transaction(
    results.slice(0, 60).flatMap(({ item, missed }) => {
      const had = existing.get(item.id);
      if (missed)
        return [
          prisma.quizMiss.upsert({
            where: { userId_key: { userId, key: item.id } },
            create: { userId, key: item.id, pursuitId: item.pursuitId, item: item as object },
            update: { streak: 0, misses: { increment: 1 }, item: item as object },
          }),
        ];
      if (had && had.streak < 2) return [prisma.quizMiss.update({ where: { userId_key: { userId, key: item.id } }, data: { streak: had.streak + 1 } })];
      return [];
    }),
  );
}
