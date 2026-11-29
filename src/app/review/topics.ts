"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { aiBudget, requirePursuitAccess } from "@/lib/access";
import { arr, askJson, createJsonCompletion, obj, TEXT_MODEL } from "@/lib/ai";
import { CARD_STYLE } from "@/lib/curateCards";
import { parseFlashcardsResponse } from "@/lib/flashcards";
import { BILLING } from "@/lib/billingFlag";
import { FREE_MONTHLY_FLASHCARD_LIMIT, getFlashcardsThisMonth } from "@/lib/flashcardLimit";
import { getT } from "@/lib/i18n/server";
import { splitTitle } from "@/lib/text";
import { MAX_PAGES, cardsFor, cleanTopics, plainText, type Topic, type TopicPage } from "@/lib/topics";

// What to read: one page (noteId), a unit's pages (unitId; null = pages
// without a unit) or the whole subject.
export type ScanScope = { pursuitId: string; unitId?: string | null; noteId?: string };

// "Creating cards / exams", step 1: the AI goes through the pages and lists
// the topics each one is about. Nothing is written yet; the student picks.
export async function scanTopics(scope: ScanScope): Promise<{ error: string | null; pages?: TopicPage[] }> {
  const t = await getT();
  const { session } = await requirePursuitAccess(scope.pursuitId);
  const budget = await aiBudget(session.user.id, session.user.email);
  const limited = await budget.check();
  if (limited) return { error: limited };

  const notes = await prisma.note.findMany({
    where: { pursuitId: scope.pursuitId, content: { not: "" }, ...(scope.noteId ? { id: scope.noteId } : scope.unitId !== undefined ? { sectionId: scope.unitId } : {}) },
    orderBy: { createdAt: "asc" },
    take: MAX_PAGES,
    select: { id: true, content: true },
  });
  const pages = notes
    .map((n) => {
      const { title, body } = splitTitle(n.content);
      return { id: n.id, title: title || t("Sin título"), text: plainText(body) };
    })
    .filter((p) => p.text.length >= 40);
  if (pages.length === 0) return { error: t("No hay apuntes con texto para leer aquí.") };

  const found: TopicPage[] = await Promise.all(
    pages.map(async (p) => {
      const out = obj(
        await askJson(
          `A student's study note. List the 3-8 key TOPICS it covers: each one something an exam could ask about (a concept, rule, definition or technique), never a one-off detail.
For each topic give:
- "title": 2-5 words, in the note's language.
- "term": the exact word or short phrase as it is written in the note, copied character for character, or null.
- "cards": how many flashcards it deserves, 1-5 (more for the heavier topics).
Respond with ONLY JSON: {"topics": [{"title": "...", "term": "...", "cards": 3}]}

NOTE:
${p.text}`,
          { maxTokens: 900 },
        ),
      );
      return { ...p, topics: cleanTopics(arr(out.topics), p.text) };
    }),
  );
  if (found.every((p) => p.topics.length === 0)) return { error: t("No he podido encontrar temas ahora. Inténtalo otra vez.") };
  await budget.charge();
  return { error: null, pages: found.filter((p) => p.topics.length > 0) };
}

// Step 3, one page at a time: cards written only on the topics kept. With
// `replace` (resetting the exams) the page's old cards go once the new ones
// exist, so an AI failure never leaves it without any.
export async function makeCardsOnTopics(input: { pursuitId: string; noteId: string; topics: Pick<Topic, "title" | "count">[]; replace: boolean }): Promise<{ error: string | null; count?: number }> {
  const t = await getT();
  const { session } = await requirePursuitAccess(input.pursuitId);
  const note = await prisma.note.findFirst({ where: { id: input.noteId, pursuitId: input.pursuitId }, select: { id: true, content: true } });
  if (!note) return { error: t("Nota no encontrada") };
  const topics = input.topics.slice(0, 12).map((x) => ({ title: x.title.slice(0, 60), count: Math.max(1, Math.min(5, Math.round(x.count) || 3)) }));

  // Nothing kept on this page: resetting just clears its cards.
  if (topics.length === 0) {
    if (input.replace) {
      await prisma.$transaction([prisma.flashcard.deleteMany({ where: { noteId: note.id } }), prisma.note.update({ where: { id: note.id }, data: { cardsCuratedAt: new Date() } })]);
      revalidatePath("/review");
    }
    return { error: null, count: 0 };
  }

  const budget = await aiBudget(session.user.id, session.user.email);
  const limited = await budget.check();
  if (limited) return { error: limited };
  if (!budget.unlimited && (await getFlashcardsThisMonth(session.user.id)) >= FREE_MONTHLY_FLASHCARD_LIMIT) {
    return { error: t("Has llegado al límite del plan gratis: {0} tarjetas este mes.{1}", { 0: FREE_MONTHLY_FLASHCARD_LIMIT, 1: BILLING ? t(" Hazte Pro para tenerlas ilimitadas.") : "" }) };
  }

  const limit = cardsFor(topics);
  const prompt = `${note.content.slice(0, 8000)}\n\n---\n\nWrite about ${limit} flashcards on ONLY these topics of the note above (about as many as shown for each), nothing else from the note:
${topics.map((x) => `- ${x.title} (about ${x.count})`).join("\n")}
These cards prepare an exam, so ask about the THEORY, never one-off details of this work (version or API numbers, file paths, names, values someone chose).
${CARD_STYLE}
Write them in the same language as the note. For each card also write 3 plausible WRONG answers for multiple choice: they answer the same question, same type and about as long as the answer, never partially correct. Respond with ONLY a JSON object, no other text: {"cards": [{"question": "...", "answer": "...", "wrong": ["...", "...", "..."], "hint": "one short nudge that doesn't give the answer away"}]}`;
  let text: string | null | undefined;
  try {
    const completion = await createJsonCompletion({ model: TEXT_MODEL, messages: [{ role: "user", content: prompt }], response_format: { type: "json_object" } });
    text = completion.choices[0]?.message?.content;
  } catch {
    return { error: t("No se ha podido contactar con la IA. Inténtalo en unos minutos.") };
  }
  if (!text) return { error: t("La IA no ha devuelto una respuesta válida") };
  const cards = parseFlashcardsResponse(text).slice(0, limit);
  if (cards.length === 0) return { error: t("No he podido crear tarjetas de esta nota") };

  await prisma.$transaction([
    ...(input.replace ? [prisma.flashcard.deleteMany({ where: { noteId: note.id } })] : []),
    prisma.flashcard.createMany({ data: cards.map((c) => ({ pursuitId: input.pursuitId, noteId: note.id, question: c.question, answer: c.answer, distractors: c.distractors, hint: c.hint })) }),
    // Made with the topics the student chose: nothing to trim down to a few.
    prisma.note.update({ where: { id: note.id }, data: { cardsCuratedAt: new Date() } }),
  ]);
  await budget.charge();
  revalidatePath(`/pursuits/${input.pursuitId}`);
  revalidatePath("/review");
  return { error: null, count: cards.length };
}
