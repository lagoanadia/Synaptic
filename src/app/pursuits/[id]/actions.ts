"use server";

import { getT } from "@/lib/i18n/server";

import { revalidatePath } from "next/cache";
import { cleanFolderBlock, folderBlocks, type FolderBlock } from "@/lib/blocks";
import { after } from "next/server";
import { addNamedConcept, refreshUnitMap } from "@/lib/autoMap";
import { BILLING } from "@/lib/billingFlag";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { groq } from "@/lib/groq";
import type { ChatCompletionContentPartImage } from "groq-sdk/resources/chat/completions";
import { MemberRole, ProjectCardStatus } from "@/generated/prisma/client";
import { upsertContentSection } from "@/lib/sections";
import { splitTitle, withTitle } from "@/lib/text";
import { buildOrTsQuery } from "@/lib/search";
import { parseOrganizeResponse, splitMaterial } from "@/lib/organize";
import { parseJsonLoosely } from "@/lib/json";
import { MAX_VISION_IMAGES } from "@/lib/visionLimits";
import { CARD_STYLE, MAX_CARDS_PER_NOTE } from "@/lib/curateCards";
import { writeConceptQuiz } from "@/lib/internalizeAi";
import type { QuizQuestion } from "@/lib/conceptQuiz";
import { askJson, chat, languageRule, TEXT_MODEL, VISION_MODEL, createJsonCompletion } from "@/lib/ai";
import { parseFlashcardsResponse } from "@/lib/flashcards";
import { computeNextReview, dueDateAfter } from "@/lib/sm2";
import { aiBudget, requirePursuitAccess } from "@/lib/access";
import { mergeAdditions } from "@/lib/mergeNote";
import { FREE_MONTHLY_FLASHCARD_LIMIT, getFlashcardsThisMonth } from "@/lib/flashcardLimit";
import {
  classroomEmail,
  getValidAccessToken,
  listCourses,
  listCourseFiles,
  listCourseDeadlines,
  type ClassroomCourse,
  type ClassroomFile,
  type ClassroomDeadline,
} from "@/lib/googleClassroom";
import { diffLineAuthors, normalizeLineAuthors } from "@/lib/lineAuthors";
import { diagramsToBoards } from "@/lib/diagram";
import { cleanShapes } from "@/lib/whiteboard";

const requireAccess = requirePursuitAccess;

export type FormState = { error: string | null; success?: boolean; updatedAt?: string };

// Saving notes keeps that unit's concept map up to date, after the
// response (it calls the AI, so it mustn't slow the save down).
function mapLater(userId: string, pursuitId: string, unitIds: (string | null)[]) {
  for (const unitId of new Set(unitIds)) after(() => refreshUnitMap(userId, pursuitId, unitId).catch(() => {}));
}

// (pursuitId, prevState, formData) to fit useActionState once bound. They return
// errors instead of throwing so validation shows inline.
export async function addMember(
  pursuitId: string,
  _prevState: FormState,
  formData: FormData,
): Promise<FormState> {
  const t = await getT();
  const { session, pursuit } = await requireAccess(pursuitId);

  // Only the owner can invite collaborators — not just any existing member.
  if (pursuit.ownerId !== session.user.id) {
    return { error: t("Solo la propietaria puede invitar") };
  }

  // A friend picked from the list, or a typed email or @usuario.
  const friendId = formData.get("userId");
  const raw = formData.get("email");
  const who = typeof raw === "string" ? raw.trim() : "";
  if (typeof friendId !== "string" && !who) {
    return { error: t("Elige un amigo o escribe un email o @usuario") };
  }

  const role = formData.get("role");
  const memberRole: MemberRole = role === "VIEWER" ? "VIEWER" : "EDITOR";

  let invitedUser: { id: string } | null = null;
  if (typeof friendId === "string" && friendId) {
    const friendship = await prisma.friendship.findFirst({
      where: { status: "ACCEPTED", OR: [{ fromId: session.user.id, toId: friendId }, { fromId: friendId, toId: session.user.id }] },
      select: { id: true },
    });
    if (friendship) invitedUser = { id: friendId };
  } else if (who.includes("@") && !who.startsWith("@")) {
    invitedUser = await prisma.user.findUnique({ where: { email: who }, select: { id: true } });
  } else {
    invitedUser = await prisma.user.findUnique({ where: { username: who.replace(/^@/, "").toLowerCase() }, select: { id: true } });
  }
  if (!invitedUser) {
    return { error: t("No hay ninguna cuenta con ese email o @usuario — tiene que entrar en Synaptic una vez primero") };
  }
  if (invitedUser.id === session.user.id) {
    return { error: t("Es tu propia cuenta — ya eres la propietaria") };
  }

  const existingMember = await prisma.pursuitMember.findUnique({
    where: { pursuitId_userId: { pursuitId, userId: invitedUser.id } },
  });
  // Free plan: one collaborator per pursuit. Role changes are never blocked.
  if (!existingMember) {
    const owner = await prisma.user.findUniqueOrThrow({ where: { id: session.user.id } });
    if (owner.plan === "FREE") {
      const memberCount = await prisma.pursuitMember.count({ where: { pursuitId } });
      if (memberCount >= 1) {
        return {
          error:
            t("Solo puedes compartir esta asignatura con 1 persona{0}", { 0: BILLING ? t(". Hazte Pro para compartir sin límite.") : "." }),
        };
      }
    }
  }

  await prisma.pursuitMember.upsert({
    where: { pursuitId_userId: { pursuitId, userId: invitedUser.id } },
    create: { pursuitId, userId: invitedUser.id, role: memberRole },
    update: { role: memberRole },
  });

  revalidatePath(`/pursuits/${pursuitId}`);
  return { error: null };
}

export async function leavePursuit(pursuitId: string) {
  const t = await getT();
  const { session, pursuit } = await requireAccess(pursuitId);
  if (pursuit.ownerId === session.user.id) {
    throw new Error(t("No puedes salir de tu propia asignatura — elimínala"));
  }

  await prisma.pursuitMember.deleteMany({
    where: { pursuitId, userId: session.user.id },
  });

  revalidatePath("/pursuits");
}

export async function removeMember(pursuitId: string, memberId: string) {
  const t = await getT();
  const { session, pursuit } = await requireAccess(pursuitId);
  if (pursuit.ownerId !== session.user.id) {
    throw new Error(t("Solo la propietaria puede quitar personas"));
  }

  await prisma.pursuitMember.deleteMany({
    where: { id: memberId, pursuitId },
  });

  revalidatePath(`/pursuits/${pursuitId}`);
}

export async function updateMemberRole(
  pursuitId: string,
  memberId: string,
  role: string,
) {
  const t = await getT();
  const { session, pursuit } = await requireAccess(pursuitId);
  if (pursuit.ownerId !== session.user.id) {
    throw new Error(t("Solo la propietaria puede cambiar el rol"));
  }
  if (role !== "EDITOR" && role !== "VIEWER") {
    throw new Error(t("Rol no válido"));
  }

  await prisma.pursuitMember.updateMany({
    where: { id: memberId, pursuitId },
    data: { role },
  });

  revalidatePath(`/pursuits/${pursuitId}`);
}

// Creates an empty section ready to drag pages/notes onto — reuses an
// existing one by name instead of making a duplicate if it somehow
// already exists (e.g. a second browser tab creating the same name).
export async function createContentSection(pursuitId: string, name: string) {
  await requireAccess(pursuitId);
  if (name.trim() === "") return;

  await upsertContentSection(pursuitId, name);
  revalidatePath(`/pursuits/${pursuitId}`);
}

// Deletes only this Pursuit's own section — any page/note in it falls
// back to sectionId: null automatically (ON DELETE SET NULL).
export async function deleteContentSection(pursuitId: string, sectionId: string) {
  await requireAccess(pursuitId);
  await prisma.pursuitContentSection.deleteMany({
    where: { id: sectionId, pursuitId },
  });
  revalidatePath(`/pursuits/${pursuitId}`);
}

// "Nueva página": an empty page, opened straight in the page editor (the
// same one as every saved page). Empty pages left from earlier visits that
// were never written in are cleared away first.
export async function createEmptyPage(pursuitId: string, sectionId: string | null): Promise<string> {
  const { session } = await requireAccess(pursuitId);
  await prisma.brainDump.deleteMany({
    where: { pursuitId, authorId: session.user.id, content: "", notes: { none: {} }, attachments: { none: {} }, createdAt: { lt: new Date(Date.now() - 10 * 60_000) } },
  });
  const section = sectionId ? await prisma.pursuitContentSection.findFirst({ where: { id: sectionId, pursuitId }, select: { id: true } }) : null;
  const dump = await prisma.brainDump.create({ data: { pursuitId, authorId: session.user.id, content: "", sectionId: section?.id ?? null }, select: { id: true } });
  return dump.id;
}

export async function addBrainDump(
  pursuitId: string,
  _prevState: FormState,
  formData: FormData,
): Promise<FormState> {
  const t = await getT();
  const { session } = await requireAccess(pursuitId);

  const content = formData.get("content");
  const text = typeof content === "string" ? content.trim() : "";

  if (!text) {
    return { error: t("Escribe algo primero") };
  }

  // Images were already uploaded (via uploadImage, as each one was picked)
  // and are embedded as `![image](url)` markers inside `text` itself — so
  // there's no separate file to handle here, just the finished content.
  const images = Array.from(text.matchAll(/!\[image\]\(([^)]+)\)/g)).map(
    (m) => m[1],
  );

  const sectionId = formData.get("sectionId");
  const section =
    typeof sectionId === "string" && sectionId
      ? await prisma.pursuitContentSection.findFirst({ where: { id: sectionId, pursuitId }, select: { id: true } })
      : null;

  await prisma.brainDump.create({
    data: {
      pursuitId,
      authorId: session.user.id,
      content: text,
      images,
      lineAuthorIds: text.split("\n").map(() => session.user.id),
      sectionId: section?.id ?? null,
    },
  });

  await prisma.pursuit.update({
    where: { id: pursuitId },
    data: { lastTouchedAt: new Date() },
  });

  revalidatePath(`/pursuits/${pursuitId}`);
  // No redirect() here — combined with useActionState this crashed the
  // page (minified React error #441). Navigation happens client-side in
  // NewDumpForm once it sees `success: true`.
  mapLater(session.user.id, pursuitId, [section?.id ?? null]);
  return { error: null, success: true };
}

export async function updateBrainDump(
  pursuitId: string,
  dumpId: string,
  _prevState: FormState,
  formData: FormData,
): Promise<FormState> {
  const t = await getT();
  const { session } = await requireAccess(pursuitId);

  const dump = await prisma.brainDump.findFirst({
    where: { id: dumpId, pursuitId },
  });
  if (!dump) {
    return { error: t("Página no encontrada") };
  }

  const content = formData.get("content");
  // A form sends line breaks as \r\n; pages are stored with \n.
  const text = typeof content === "string" ? content.replace(/\r\n?/g, "\n").trim() : "";
  if (!text) {
    return { error: t("Escribe algo primero") };
  }

  const images = Array.from(text.matchAll(/!\[image\]\(([^)]+)\)/g)).map(
    (m) => m[1],
  );

  const oldLines = (dump.content ?? "").split("\n");
  const oldLineAuthorIds = normalizeLineAuthors(oldLines, dump.lineAuthorIds, dump.authorId);
  const lineAuthorIds = diffLineAuthors(oldLines, oldLineAuthorIds, text.split("\n"), session.user.id);

  // Optimistic concurrency: the version this editor loaded (see updateNote).
  const expectedUpdatedAt = formData.get("expectedUpdatedAt");
  const now = new Date();
  const result = await prisma.brainDump.updateMany({
    where: {
      id: dumpId,
      pursuitId,
      ...(typeof expectedUpdatedAt === "string" && expectedUpdatedAt
        ? { updatedAt: new Date(expectedUpdatedAt) }
        : {}),
    },
    // Rewriting a dump makes whatever note it was folded into stale, so it
    // goes back to processed:false — the same "needs organizing" state a
    // brand new dump starts in — and reappears in the Organize count.
    data: { content: text, images, processed: false, lineAuthorIds, updatedAt: now },
  });

  if (result.count === 0) {
    return {
      error:
        t("Alguien ha cambiado esta página desde que la abriste: recarga para ver su versión antes de guardar encima."),
    };
  }

  await prisma.pursuit.update({
    where: { id: pursuitId },
    data: { lastTouchedAt: new Date() },
  });

  revalidatePath(`/pursuits/${pursuitId}`);
  revalidatePath(`/pursuits/${pursuitId}/dump/${dumpId}`);
  mapLater(session.user.id, pursuitId, [dump.sectionId]);
  return { error: null, success: true, updatedAt: now.toISOString() };
}

export async function deleteBrainDump(pursuitId: string, dumpId: string) {
  await requireAccess(pursuitId);
  await prisma.brainDump.deleteMany({ where: { id: dumpId, pursuitId } });
  revalidatePath(`/pursuits/${pursuitId}`);
}

// Returns { error } instead of throwing: it's called from a button, not a form.
// A long page on Groq's free plan doesn't fit one request (8,000 tokens a
// minute, counting the answer). So it's organized in parts — split at its
// headings, a couple at a time on two models (each has its own allowance),
// waiting when Groq says so — and the parts are put back together as one
// note. The student never has to split anything.
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function organizeInParts(material: string, promptTail: (part: string) => string): Promise<{ content: string; tags: string[] } | null> {
  const parts = splitMaterial(material);
  const models = [TEXT_MODEL, "openai/gpt-oss-20b"];
  const system = await languageRule();
  const one = async (part: string, i: number): Promise<{ content: string; tags: string[] } | null> => {
    const note = `\n\nThis is part ${i + 1} of ${parts.length} of ONE long page, organized in parts that will be joined in order. Organize ONLY this part, completely. ${
      i === 0 ? "Start with the page's \"# \" title." : "Do NOT write the page's title again: start straight with this part's own \"## \" headings."
    }`;
    for (let attempt = 0; attempt < 5; attempt++) {
      const model = models[(i + attempt) % models.length];
      try {
        const c = await groq.chat.completions.create({
          model,
          messages: [{ role: "system", content: system }, { role: "user", content: promptTail(part) + note }],
          response_format: { type: "json_object" },
          max_completion_tokens: 3800,
        });
        const text = c.choices[0]?.message?.content;
        if (text) return parseOrganizeResponse(text);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        console.error("Organize part failed", i + 1, model, msg.slice(0, 300));
        // "Please try again in 10.5s": wait that long (the minute's allowance refills).
        const wait = /try again in ([\d.]+)s/i.exec(msg);
        await sleep(Math.min(60, wait ? Number(wait[1]) + 1 : 8) * 1000);
      }
    }
    return null;
  };
  // Two at a time (one per model), in order.
  const out: ({ content: string; tags: string[] } | null)[] = [];
  for (let i = 0; i < parts.length; i += 2) out.push(...(await Promise.all(parts.slice(i, i + 2).map((p, k) => one(p, i + k)))));
  if (out.some((r) => !r)) return null;
  const done = out as { content: string; tags: string[] }[];
  return { content: done.map((r) => r.content.trim()).join("\n\n"), tags: [...new Set(done.flatMap((r) => r.tags))].slice(0, 3) };
}

export async function organizeDumps(
  pursuitId: string,
  dumpIds?: string[],
): Promise<{ error: string | null }> {
  const t = await getT();
  const { session } = await requireAccess(pursuitId);
  const budget = await aiBudget(session.user.id, session.user.email);
  const limited = await budget.check();
  if (limited) return { error: limited };

  const dumps = await prisma.brainDump.findMany({
    where: {
      pursuitId,
      processed: false,
      ...(dumpIds && dumpIds.length > 0 ? { id: { in: dumpIds } } : {}),
    },
    orderBy: { createdAt: "asc" },
  });

  if (dumps.length === 0) {
    return { error: t("No hay notas nuevas que organizar") };
  }

  const existingTags = await prisma.tag.findMany({
    where: { pursuitId },
    select: { name: true },
  });

  // dump.content already has any images inlined as `![image](url)` markers
  // (that's how the composer saves them) — no need to also list them
  // separately in the prompt text, that would just duplicate the same URL.
  const rawMaterial = dumps.map((dump) => dump.content ?? "").join("\n---\n");

  // The vision model takes a few images per call; oldest first.
  const imageUrls = dumps.flatMap((dump) => dump.images).slice(0, MAX_VISION_IMAGES);
  const hasImages = imageUrls.length > 0;

  const prompt = `${rawMaterial}\n---\nExisting tags for this pursuit: ${
    existingTags.map((t) => t.name).join(", ") || "(none yet)"
  }${
    hasImages
      ? `\n\n${imageUrls.length} image(s) referenced above are attached below for you to actually look at — use what's in them, don't just guess from the surrounding text.`
      : ""
  }\n\nIn the material above, a line break the author typed on its own (not
just a long sentence that happens to wrap) usually marks a separate point,
fact, or step, even without a "-" or "1." in front of it — don't flatten
several such lines into one run-on paragraph. When in doubt, a short line
followed by another short line is almost always two separate points.

Synthesize the material above into one organized, structured note.

Format the note's content using ONLY this exact set of shortcuts — nothing
else, since the app only knows how to render these (anything not listed
here, like #### or standard \`\`\` code fences, would show up as literal
stray characters instead of formatting):
- "# " at the start of a line for a heading (also "## " and "### " for
  smaller headings — never more than three #s)
- "! " at the start of a line for a callout / key takeaway (always "!",
  a space, then the text)
- "**bold**" for key terms: two asterisks on each side, nothing else (no
  single quotes or other marks around terms)
- \`code\` (one backtick on each side) only for a short bit of code
  inside a sentence, like \`onCreate\` or \`null\`; never three backticks
- "- " at the start of a line for a bullet list
- "1. " (etc.) at the start of a line for a numbered list — a numbered
  list is ONE list: number its items 1, 2, 3, 4... in order and keep
  going up for every item that belongs to it, even if each one also has
  its own explanation/answer underneath (see nesting below). Never
  restart at "1." for each item — a blank line between items (or
  anything that isn't itself a nested sub-item right under the item
  above) splits it into a separate list, and that separate list visually
  restarts its own count at 1, however it's numbered in this text.
- "a. " (etc.) at the start of a line for a lettered list — also used,
  indented two spaces under a numbered item, to attach that item's own
  follow-up (an answer, a sub-point) WITHOUT a blank line before it, so
  it stays nested inside that same numbered item instead of breaking the
  numbered list in two. For Q&A-style material specifically, write each
  question as a numbered item and its answer as that item's own nested
  lettered sub-item, not as a separate paragraph below it.
- "**text**" for bold — no other inline styling
- "| cell | cell | cell |" for a table row — the first row is the header;
  every row needs the same number of cells, and consecutive rows with no
  blank line between them form one table. Only use this for genuinely
  tabular data (comparisons, options with several attributes each) — don't
  force a table where a bullet list reads better.
- A line with just "<" (optionally followed directly by a language name,
  e.g. "<python" or "<sql" — leave it bare if the material doesn't say),
  then the code verbatim on its own lines, then a line with just ">" to
  close it — this is the ONLY way to preserve a code snippet from the
  material above; never use \`\`\` for this, and never reformat/prettify the
  code inside, keep it exactly as written.
- "![image](url)" to keep a referenced image, EXACTLY as it appears in the
  material above, verbatim and on its own line. This is mandatory whenever
  the material contains one — never skip it, never describe the image in
  words instead, and never write its bare url as plain text.
- Side-by-side columns, when the material puts things next to each other
  to compare them (two boxes on a slide, "A vs B", before / after, pros /
  cons, two methods): a line with just ":::columns", then the first
  column's blocks (a "### " heading and its bullets, say), a line with just
  ":::|", the next column's blocks, and a line with just ":::" to close.
  2 or 3 columns. Use it whenever the material is laid out that way —
  don't turn such a comparison into one long list — but never for a
  single list.
- A diagram, when the material describes or shows one that is better drawn
  than read (a process or cycle of steps, a flow from one thing to another,
  a hierarchy, what calls / contains / produces what): a line with
  "<<diagram flow" (left to right) or "<<diagram tree" (top to bottom), then
  one arrow per line, "Box A -> Box B" (1-5 words per box, the same box
  written the same way each time), then a line with just ">>". It becomes a
  drawing in the note. Only for real diagrams, at most 3 in a note, and
  still explain the idea in text around it.
Plain paragraphs need no marker. Keep it to one blank line between blocks.

Write the note in the user's language. Keep code, technical terms and quotes as they
are. Exception: if the material is for learning a foreign language
(e.g. English class), keep its examples and vocabulary in that language.

Your response is itself JSON, so a literal double-quote character
anywhere in the note's content has to be escaped perfectly to stay
valid — if the material above already has double quotes around a word
or phrase (a quoted answer, a title, a quote), use single quotes ' '
instead when reproducing it, rather than risk an unescaped " breaking
the response.

Then suggest 1-3 short lowercase tags — reuse an existing tag if one
genuinely fits, otherwise propose a new short one. Respond with ONLY a
JSON object, no other text: {"content": "...", "tags": ["...", "..."]}`;

  // Too long for the AI's per-minute limit (Groq's free plan): in parts.
  const tooLong = (e: unknown) => /too large|Limit \d+, Requested/i.test(e instanceof Error ? e.message : String(e));
  const tail = (part: string) => part + prompt.slice(rawMaterial.length);
  let text: string | undefined;
  const inParts = async () => {
    const r = await organizeInParts(rawMaterial, tail);
    return r ? JSON.stringify(r) : undefined;
  };
  // Only what the usual model can't take at all (≈7,000 tokens) goes in parts.
  if (!hasImages && prompt.length > 26000) text = await inParts();
  let completion;
  if (!text) try {
    completion = await createJsonCompletion({
      // As it always was: the vision model, for text and pictures alike. Its
      // free-plan limit counts only what's sent (≈7,000 tokens), so normal
      // pages fit; the text model also counts the answer and doesn't.
      model: VISION_MODEL,
      messages: [
        {
          role: "user",
          content: hasImages
            ? [
                { type: "text", text: prompt },
                ...imageUrls.map(
                  (url): ChatCompletionContentPartImage => ({
                    type: "image_url",
                    image_url: { url },
                  }),
                ),
              ]
            : prompt,
        },
      ],
      response_format: { type: "json_object" },
      // Explicit cap: Groq's default cuts long notes off mid-JSON.
      max_completion_tokens: 16000,
    });
  } catch (err) {
    if (tooLong(err) && !hasImages) {
      text = await inParts();
      if (!text) return { error: t("No se ha podido contactar con la IA. Inténtalo en unos minutos.") };
    } else if (hasImages) {
      // If the vision model fails (Groq retires models without warning), retry with
      // the text model; the image markers still say where pictures were.
      try {
        completion = await createJsonCompletion({
          model: TEXT_MODEL,
          messages: [{ role: "user", content: prompt }],
          response_format: { type: "json_object" },
          max_completion_tokens: 16000,
        });
      } catch (err2) {
        // Too long for one go: the text in parts (the pictures stay as markers).
        text = tooLong(err2) ? await inParts() : undefined;
        if (!text) return { error: t("No se ha podido contactar con la IA. Inténtalo en unos minutos.") };
      }
    } else {
      // Groq down, its own rate limit, network blip, etc. — none of this
      // used up the user's daily quota (incrementOrganizeUsage runs
      // further down, only once we know a call actually succeeded).
      return {
        error: t("No se ha podido contactar con la IA. Inténtalo en unos minutos."),
      };
    }
  }

  text ??= completion?.choices[0]?.message?.content ?? undefined;
  if (!text) {
    return { error: t("La IA no ha devuelto una respuesta válida") };
  }

  await budget.charge();

  // Extracted to lib/organize.ts as a pure function — see its tests for
  // the broken-response cases this handles (invalid JSON, missing
  // fields, prose wrapped around the JSON).
  const parsed = parseOrganizeResponse(text);
  const tagNames = parsed.tags;
  // Diagrams the AI wrote ("<<diagram … >>") become whiteboards in the note.
  // "1. - Preparar": a stray dash after the number (the AI mixing lists).
  const listed = parsed.content.replace(/^(\s*\d+\.)\s+[-•]\s+/gm, "$1 ");
  const noteContent = await diagramsToBoards(listed, async (shapes) => {
    const b = await prisma.whiteboard.create({ data: { pursuitId, data: cleanShapes(shapes) } });
    return `/api/boards/${b.id}`;
  }).catch(() => listed);

  // Sequential, not Promise.all: two concurrent upserts on the same
  // (pursuitId, name) unique key can race each other in Postgres.
  const tagRecords = [];
  for (const name of tagNames) {
    tagRecords.push(
      await prisma.tag.upsert({
        where: { pursuitId_name: { pursuitId, name } },
        create: { pursuitId, name },
        update: {},
      }),
    );
  }

  // Only when every dump going in agrees on the same section — a note
  // Organized from a mix of sections (or none) starts unsectioned rather
  // than guessing which one it "mostly" belongs to.
  const firstSectionId = dumps[0].sectionId;
  const sharedSectionId =
    firstSectionId !== null && dumps.every((d) => d.sectionId === firstSectionId)
      ? firstSectionId
      : null;

  await prisma.note.create({
    data: {
      pursuitId,
      content: noteContent,
      sectionId: sharedSectionId,
      sourceDumps: { connect: dumps.map((d) => ({ id: d.id })) },
      tags: { connect: tagRecords.map((t) => ({ id: t.id })) },
    },
  });

  await prisma.brainDump.updateMany({
    where: { id: { in: dumps.map((d) => d.id) } },
    data: { processed: true, organizedAt: new Date() },
  });

  await prisma.pursuit.update({
    where: { id: pursuitId },
    data: { lastTouchedAt: new Date() },
  });

  revalidatePath(`/pursuits/${pursuitId}`);
  mapLater(session.user.id, pursuitId, dumps.map((d) => d.sectionId));
  return { error: null };
}

// Optimistic concurrency: only updates if the note is still the version this
// editor loaded, so a stale save can't overwrite a newer one.
export async function updateNote(
  pursuitId: string,
  noteId: string,
  content: string,
  expectedUpdatedAt: string,
): Promise<{ error: string | null; conflict?: boolean; updatedAt?: string }> {
  const t = await getT();
  const { session } = await requireAccess(pursuitId);
  const userId = session.user.id;

  const text = content.trim();
  if (!text) {
    return { error: t("La nota no puede estar vacía") };
  }

  const now = new Date();
  const result = await prisma.note.updateMany({
    where: { id: noteId, pursuitId, updatedAt: new Date(expectedUpdatedAt) },
    data: { content: text, updatedAt: now },
  });

  if (result.count === 0) {
    const current = await prisma.note.findFirst({ where: { id: noteId, pursuitId } });
    if (!current) return { error: t("Esta nota ya no existe.") };
    return {
      error:
        t("Alguien ha cambiado esta nota desde que la abriste: recarga para ver su versión antes de guardar encima."),
      conflict: true,
    };
  }

  revalidatePath(`/pursuits/${pursuitId}`);
  const saved = await prisma.note.findFirst({ where: { id: noteId, pursuitId }, select: { sectionId: true } });
  mapLater(userId, pursuitId, [saved?.sectionId ?? null]);
  return { error: null, updatedAt: now.toISOString() };
}

export async function deleteNote(pursuitId: string, noteId: string) {
  await requireAccess(pursuitId);

  const note = await prisma.note.findFirst({
    where: { id: noteId, pursuitId },
    select: { sourceDumps: { select: { id: true } } },
  });

  await prisma.note.deleteMany({ where: { id: noteId, pursuitId } });

  // A page is "organized" only while some note still references it.
  for (const dump of note?.sourceDumps ?? []) {
    const stillReferenced = await prisma.note.findFirst({
      where: { sourceDumps: { some: { id: dump.id } } },
    });
    if (!stillReferenced) {
      await prisma.brainDump.update({
        where: { id: dump.id },
        data: { processed: false },
      });
    }
  }

  revalidatePath(`/pursuits/${pursuitId}`);
}

export async function isClassroomConnected(): Promise<boolean> {
  const session = await auth();
  if (!session?.user?.id) return false;
  const connection = await prisma.googleClassroomConnection.findUnique({
    where: { userId: session.user.id },
  });
  return !!connection;
}

// Per-subject opt-in. Turning it off only hides it; the connection and linked
// course stay.
export async function setClassroomEnabled(pursuitId: string, enabled: boolean) {
  await requireAccess(pursuitId);
  await prisma.pursuit.update({ where: { id: pursuitId }, data: { classroomEnabled: enabled } });
  revalidatePath(`/pursuits/${pursuitId}`);
}

export async function disconnectClassroom(pursuitId: string) {
  const t = await getT();
  const session = await auth();
  if (!session?.user?.id) throw new Error(t("No has iniciado sesión"));
  await prisma.googleClassroomConnection.deleteMany({ where: { userId: session.user.id } });
  revalidatePath(`/pursuits/${pursuitId}`);
}

export async function listClassroomCourses(): Promise<
  { error: string | null; courses?: ClassroomCourse[] }
> {
  const t = await getT();
  const session = await auth();
  if (!session?.user?.id) return { error: t("No has iniciado sesión") };

  const accessToken = await getValidAccessToken(session.user.id);
  if (!accessToken) return { error: t("No estás conectada a Google Classroom") };

  try {
    return { error: null, courses: await listCourses(accessToken) };
  } catch {
    return { error: t("No se ha podido conectar con Google Classroom. Prueba a reconectar.") };
  }
}

export async function listClassroomFiles(
  courseId: string,
): Promise<{ error: string | null; files?: ClassroomFile[] }> {
  const t = await getT();
  const session = await auth();
  if (!session?.user?.id) return { error: t("No has iniciado sesión") };

  const accessToken = await getValidAccessToken(session.user.id);
  if (!accessToken) return { error: t("No estás conectada a Google Classroom") };

  try {
    return { error: null, files: await listCourseFiles(accessToken, courseId, await classroomEmail(session.user.id)) };
  } catch {
    return { error: t("No se han podido cargar los archivos de ese curso.") };
  }
}

// Remembers the course for this subject; the name is cached for display.
export async function setClassroomCourse(
  pursuitId: string,
  courseId: string,
  courseName: string,
) {
  await requireAccess(pursuitId);
  await prisma.pursuit.update({
    where: { id: pursuitId },
    data: { classroomCourseId: courseId, classroomCourseName: courseName },
  });
  revalidatePath(`/pursuits/${pursuitId}`);
}

// Runs on every page load, not on a click, so every failure (access included)
// becomes an empty result instead of an error page.
export async function listPursuitDeadlines(
  pursuitId: string,
): Promise<{ error: string | null; deadlines?: ClassroomDeadline[] }> {
  const t = await getT();
  try {
    const { session, pursuit } = await requireAccess(pursuitId);
    if (!pursuit.classroomCourseId) return { error: null, deadlines: [] };

    const accessToken = await getValidAccessToken(session.user.id);
    if (!accessToken) return { error: t("No estás conectada a Google Classroom") };

    return {
      error: null,
      deadlines: await listCourseDeadlines(accessToken, pursuit.classroomCourseId, await classroomEmail(session.user.id)),
    };
  } catch {
    return { error: t("No se han podido cargar las entregas de ese curso.") };
  }
}

// Stored as a link to the Drive file, not a copy.
export async function importClassroomFile(pursuitId: string, name: string, url: string) {
  await requireAccess(pursuitId);
  await prisma.attachment.create({
    data: { pursuitId, name, url, size: 0 },
  });
  revalidatePath(`/pursuits/${pursuitId}`);
}

export async function addPursuitTag(
  pursuitId: string,
  _prevState: FormState,
  formData: FormData,
): Promise<FormState> {
  const t = await getT();
  const { session } = await requireAccess(pursuitId);

  const name = formData.get("name");
  if (typeof name !== "string" || name.trim() === "") {
    return { error: t("Falta el nombre de la etiqueta") };
  }

  const tag = await prisma.pursuitTag.upsert({
    where: { userId_name: { userId: session.user.id, name: name.trim() } },
    create: { userId: session.user.id, name: name.trim() },
    update: {},
  });

  await prisma.pursuit.update({
    where: { id: pursuitId },
    data: { pursuitTags: { connect: { id: tag.id } } },
  });

  revalidatePath(`/pursuits/${pursuitId}`);
  return { error: null };
}

export async function removePursuitTag(pursuitId: string, tagId: string) {
  await requireAccess(pursuitId);

  // Only disconnects the tag from this pursuit — PursuitTag is scoped to
  // the user and may be attached to other pursuits, so the tag itself
  // isn't deleted.
  await prisma.pursuit.update({
    where: { id: pursuitId },
    data: { pursuitTags: { disconnect: { id: tagId } } },
  });

  revalidatePath(`/pursuits/${pursuitId}`);
}

export async function renamePursuit(pursuitId: string, title: string) {
  const t = await getT();
  await requireAccess(pursuitId);

  const trimmed = title.trim();
  if (!trimmed) {
    throw new Error(t("El título no puede estar vacío"));
  }

  await prisma.pursuit.update({
    where: { id: pursuitId },
    data: { title: trimmed },
  });

  revalidatePath(`/pursuits/${pursuitId}`);
  revalidatePath("/pursuits");
}

// Empty saves as null.
export async function updateStatusNote(pursuitId: string, note: string) {
  await requireAccess(pursuitId);

  await prisma.pursuit.update({
    where: { id: pursuitId },
    data: { statusNote: note.trim() === "" ? null : note },
  });

  revalidatePath(`/pursuits/${pursuitId}`);
}

const ASK_CONTEXT_LIMIT = 6;

// "Ask your subject": retrieval with full-text search (shared words) instead of
// embeddings (shared meaning). Enough at personal scale; switch when searches
// clearly miss.
// explain: the text the student selected in a page, to explain simply. Their
// notes are context, but general knowledge is allowed (a command, a term…).
export async function askPursuit(
  pursuitId: string,
  question: string,
  explain = false,
): Promise<{ error: string | null; answer?: string }> {
  const t = await getT();
  const { session } = await requireAccess(pursuitId);
  const q = question.trim();
  if (!q) return { error: t("Escribe una pregunta primero") };

  const budget = await aiBudget(session.user.id, session.user.email);
  const limited = await budget.check();
  if (limited) return { error: limited };

  const tsQuery = buildOrTsQuery(q);
  if (!tsQuery) return { error: t("Escribe una pregunta primero") };

  const [dumpMatches, noteMatches] = await Promise.all([
    prisma.$queryRaw<{ content: string | null; rank: number }[]>`
      SELECT content, ts_rank("searchVector", to_tsquery('simple', ${tsQuery})) AS rank
      FROM "BrainDump"
      WHERE "pursuitId" = ${pursuitId}
        AND "searchVector" @@ to_tsquery('simple', ${tsQuery})
      ORDER BY rank DESC
      LIMIT ${ASK_CONTEXT_LIMIT}
    `,
    prisma.$queryRaw<{ content: string; rank: number }[]>`
      SELECT content, ts_rank("searchVector", to_tsquery('simple', ${tsQuery})) AS rank
      FROM "Note"
      WHERE "pursuitId" = ${pursuitId}
        AND "searchVector" @@ to_tsquery('simple', ${tsQuery})
      ORDER BY rank DESC
      LIMIT ${ASK_CONTEXT_LIMIT}
    `,
  ]);

  const contextPieces = [...dumpMatches, ...noteMatches]
    .sort((a, b) => b.rank - a.rank)
    .slice(0, ASK_CONTEXT_LIMIT)
    .map((m) => m.content ?? "")
    .filter((c) => c.trim() !== "");

  const context =
    contextPieces.length > 0
      ? contextPieces.map((c, i) => `[${i + 1}]\n${c}`).join("\n\n")
      : "(No matching content found in this pursuit.)";

  const prompt = explain
    ? `A student selected this from their notes and wants it explained simply:\n\n"""\n${q.slice(0, 4000)}\n"""\n\nRelated parts of their notes (may help, may not):\n\n${context.slice(0, 8000)}\n\n---\n\nExplain what it means and what it does, clearly and simply, as to a first-year programming student. Use your general knowledge (commands, code, terms) — don't limit yourself to the notes. If it's code or commands, go piece by piece. Plain prose and short lines; no markdown headings. Reply in the user's language.`
    : `Context from this pursuit's brain dumps and organized notes (this may be written in a different language than the question below — that's normal, ignore it for the purpose of picking a reply language):\n\n${context}\n\n---\n\nQuestion: ${q}\n\nAnswer using ONLY the context above — never use outside knowledge, even if you know the answer. If the context doesn't contain the answer, say plainly that this pursuit's notes don't cover it. IMPORTANT: reply in the same language as the Question above, never the language of the context — even if every word of the context is in a different language, translate the substance and answer in the Question's language. Plain prose (no markdown formatting), and keep it short.`;

  let completion;
  try {
    completion = await chat({
      model: TEXT_MODEL,
      messages: [{ role: "system", content: await languageRule() }, { role: "user", content: prompt }],
    });
  } catch {
    return {
      error: t("No se ha podido contactar con la IA. Inténtalo en unos minutos."),
    };
  }

  const answer = completion.choices[0]?.message?.content;
  if (!answer) {
    return { error: t("La IA no ha devuelto una respuesta válida") };
  }

  await budget.charge();

  return { error: null, answer };
}

const WHISPER_MODEL = "whisper-large-v3-turbo";

// Voice notes: the browser already uploaded the audio; Groq gets the URL.
export async function transcribeAudio(
  pursuitId: string,
  audioUrl: string,
): Promise<{ error: string | null; text?: string }> {
  const t = await getT();
  const { session } = await requireAccess(pursuitId);
  const budget = await aiBudget(session.user.id, session.user.email);
  const limited = await budget.check();
  if (limited) return { error: limited };

  let transcription;
  try {
    transcription = await groq.audio.transcriptions.create({
      model: WHISPER_MODEL,
      url: audioUrl,
    });
  } catch {
    return {
      error: t("No se ha podido contactar con la IA. Inténtalo en unos minutos."),
    };
  }

  if (!transcription.text.trim()) {
    return { error: t("No he oído nada en esa grabación") };
  }

  await budget.charge();

  return { error: null, text: transcription.text };
}

// Generates flashcards from one organized note. Shares the daily AI
// quota like every other Groq-calling action here.
export async function generateFlashcards(
  pursuitId: string,
  noteId: string,
): Promise<{ error: string | null; count?: number }> {
  const t = await getT();
  const { session } = await requireAccess(pursuitId);
  const budget = await aiBudget(session.user.id, session.user.email);
  const limited = await budget.check();
  if (limited) return { error: limited };

  // Monthly flashcard cap for free accounts, counted on owned pursuits.
  if (!budget.unlimited) {
    const generatedThisMonth = await getFlashcardsThisMonth(session.user.id);
    if (generatedThisMonth >= FREE_MONTHLY_FLASHCARD_LIMIT) {
      return {
        error: t("Has llegado al límite del plan gratis: {0} tarjetas este mes.{1}", { 0: FREE_MONTHLY_FLASHCARD_LIMIT, 1: BILLING ? t(" Hazte Pro para tenerlas ilimitadas.") : "" }),
      };
    }
  }

  const note = await prisma.note.findFirst({ where: { id: noteId, pursuitId } });
  if (!note) {
    return { error: t("Nota no encontrada") };
  }

  const prompt = `${note.content}\n\n---\n\nWrite at most ${MAX_CARDS_PER_NOTE} flashcards (fewer if the note has fewer important ideas) about the MOST important ideas of the note above — quality over quantity: what something is, what it is for, why, how it differs from a close one. These cards prepare an exam, so ask about the THEORY, never one-off details of this work (version or API numbers, file paths, names, values someone chose). If the note is an assignment, ask about the concept behind it.
${CARD_STYLE}
Write them in the same language as the note. For each card also write 3 plausible WRONG answers for multiple choice: they answer the same question, same type and about as long as the answer, never partially correct. Respond with ONLY a JSON object, no other text: {"cards": [{"question": "...", "answer": "...", "wrong": ["...", "...", "..."], "hint": "one short nudge that doesn't give the answer away"}]}`;

  let completion;
  try {
    completion = await createJsonCompletion({
      model: TEXT_MODEL,
      messages: [{ role: "user", content: prompt }],
      response_format: { type: "json_object" },
    });
  } catch {
    return {
      error: t("No se ha podido contactar con la IA. Inténtalo en unos minutos."),
    };
  }

  const text = completion.choices[0]?.message?.content;
  if (!text) {
    return { error: t("La IA no ha devuelto una respuesta válida") };
  }

  const cards = parseFlashcardsResponse(text).slice(0, MAX_CARDS_PER_NOTE);
  if (cards.length === 0) {
    return { error: t("No he podido crear tarjetas de esta nota") };
  }

  await prisma.flashcard.createMany({
    data: cards.map((c) => ({
      pursuitId,
      noteId,
      question: c.question,
      answer: c.answer,
      distractors: c.distractors,
      hint: c.hint,
    })),
  });
  // Made with the new rules: nothing to trim.
  await prisma.note.update({ where: { id: noteId }, data: { cardsCuratedAt: new Date() } });

  await budget.charge();

  revalidatePath(`/pursuits/${pursuitId}`);
  return { error: null, count: cards.length };
}

// One card from a passage you selected in the editor ("Crear tarjeta").
export async function cardFromSelection(
  pursuitId: string,
  passage: string,
  noteId: string | null,
): Promise<{ error: string | null; question?: string }> {
  const t = await getT();
  const { session } = await requireAccess(pursuitId);
  const text = passage.trim().slice(0, 2000);
  if (!text) return { error: t("Selecciona un trozo de texto") };
  const budget = await aiBudget(session.user.id, session.user.email);
  const limited = await budget.check();
  if (limited) return { error: limited };
  if (!budget.unlimited && (await getFlashcardsThisMonth(session.user.id)) >= FREE_MONTHLY_FLASHCARD_LIMIT) {
    return { error: t("Has llegado al límite del plan gratis: {0} tarjetas este mes.", { 0: FREE_MONTHLY_FLASHCARD_LIMIT }) };
  }

  const prompt = `${text}\n\n---\n\nWrite exactly ONE flashcard that tests the key idea of the passage above. Short, specific question that makes sense on its own months later (name the topic, never "el ejemplo" or "la recomendación"); about the idea, not the details of an example used to explain it; short answer (a fact, a term, a definition). Same language as the passage. Also 3 plausible WRONG answers of the same type, about as long as the answer (±20%) and as detailed, so the right one never stands out as the longest. Respond with ONLY a JSON object: {"cards": [{"question": "...", "answer": "...", "wrong": ["...", "...", "..."], "hint": "a short nudge that doesn't give the answer away"}]}`;
  let completion;
  try {
    completion = await createJsonCompletion({
      model: TEXT_MODEL,
      messages: [{ role: "user", content: prompt }],
      response_format: { type: "json_object" },
    });
  } catch {
    return { error: t("No se ha podido contactar con la IA. Inténtalo en unos minutos.") };
  }
  const card = parseFlashcardsResponse(completion.choices[0]?.message?.content ?? "")[0];
  if (!card) return { error: t("No he podido crear la tarjeta") };

  const ownNote = noteId ? await prisma.note.findFirst({ where: { id: noteId, pursuitId }, select: { id: true } }) : null;
  await prisma.flashcard.create({
    data: { pursuitId, noteId: ownNote?.id ?? null, question: card.question, answer: card.answer, distractors: card.distractors, hint: card.hint },
  });
  // A card the student made by hand must not be trimmed away with the AI's
  // own ("keep the 4 best"): the note counts as done, so Repasar shows it.
  if (ownNote) await prisma.note.updateMany({ where: { id: ownNote.id, cardsCuratedAt: null }, data: { cardsCuratedAt: new Date() } });
  await budget.charge();
  revalidatePath(`/pursuits/${pursuitId}`);
  return { error: null, question: card.question };
}

// Applies one SM-2 review (see lib/sm2.ts) and reschedules the card.
// quality is a 0-5 self-rating of how well the card was recalled just
// now, same scale as SuperMemo/Anki use.
export async function reviewFlashcard(
  pursuitId: string,
  flashcardId: string,
  quality: number,
) {
  const t = await getT();
  await requireAccess(pursuitId);

  const card = await prisma.flashcard.findFirst({
    where: { id: flashcardId, pursuitId },
  });
  if (!card) {
    throw new Error(t("Tarjeta no encontrada"));
  }

  const next = computeNextReview(
    { interval: card.interval, easeFactor: card.easeFactor, repetitions: card.repetitions },
    quality,
  );

  await prisma.flashcard.update({
    where: { id: flashcardId },
    data: {
      interval: next.interval,
      easeFactor: next.easeFactor,
      repetitions: next.repetitions,
      dueDate: dueDateAfter(next.interval),
      reviewedAt: new Date(),
    },
  });

  revalidatePath(`/pursuits/${pursuitId}`);
}

export async function deleteFlashcard(pursuitId: string, flashcardId: string) {
  await requireAccess(pursuitId);
  await prisma.flashcard.deleteMany({ where: { id: flashcardId, pursuitId } });
  revalidatePath(`/pursuits/${pursuitId}`);
}

// ── Projects (a per-Pursuit Kanban board for a single deliverable) ─────────

export async function createProject(pursuitId: string, title: string, dueDate: string | null) {
  const t = await getT();
  await requireAccess(pursuitId);
  if (title.trim() === "") {
    throw new Error(t("Falta el título"));
  }
  const project = await prisma.project.create({
    data: {
      pursuitId,
      title: title.trim(),
      dueDate: dueDate ? new Date(dueDate) : null,
    },
  });
  revalidatePath(`/pursuits/${pursuitId}`);
  return project.id;
}

export async function deleteProject(pursuitId: string, projectId: string) {
  await requireAccess(pursuitId);
  // ProjectCard has ON DELETE CASCADE on projectId, so its cards go with it.
  await prisma.project.deleteMany({ where: { id: projectId, pursuitId } });
  revalidatePath(`/pursuits/${pursuitId}`);
}

export async function updateProjectDueDate(
  pursuitId: string,
  projectId: string,
  dueDate: string | null,
) {
  await requireAccess(pursuitId);
  await prisma.project.updateMany({
    where: { id: projectId, pursuitId },
    data: { dueDate: dueDate ? new Date(dueDate) : null },
  });
  revalidatePath(`/pursuits/${pursuitId}/projects/${projectId}`);
}

export async function createProjectCard(
  pursuitId: string,
  projectId: string,
  status: ProjectCardStatus,
  title: string,
) {
  await requireAccess(pursuitId);
  if (title.trim() === "") return;

  // Appended past the current highest order in this column, same idea as
  // BrainDump/Note.sectionOrder — a fresh card always lands at the bottom
  // of its column instead of jumbling existing ones.
  const top = await prisma.projectCard.findFirst({
    where: { projectId, status },
    orderBy: { order: "desc" },
    select: { order: true },
  });
  await prisma.projectCard.create({
    data: {
      projectId,
      status,
      title: title.trim(),
      order: (top?.order ?? -1) + 1,
    },
  });
  revalidatePath(`/pursuits/${pursuitId}/projects/${projectId}`);
}

export async function updateProjectCard(
  pursuitId: string,
  projectId: string,
  cardId: string,
  data: { title?: string; description?: string | null },
) {
  await requireAccess(pursuitId);
  await prisma.projectCard.updateMany({
    where: { id: cardId, projectId, project: { pursuitId } },
    data: {
      ...(data.title !== undefined ? { title: data.title.trim() } : {}),
      ...(data.description !== undefined ? { description: data.description } : {}),
    },
  });
  revalidatePath(`/pursuits/${pursuitId}/projects/${projectId}`);
}

export async function deleteProjectCard(pursuitId: string, projectId: string, cardId: string) {
  await requireAccess(pursuitId);
  await prisma.projectCard.deleteMany({ where: { id: cardId, projectId, project: { pursuitId } } });
  revalidatePath(`/pursuits/${pursuitId}/projects/${projectId}`);
}

// Whole ordered id list for one column, written in one UPDATE (see
// reorderDumpSection).
export async function reorderProjectCards(
  pursuitId: string,
  projectId: string,
  status: ProjectCardStatus,
  orderedCardIds: string[],
) {
  await requireAccess(pursuitId);
  if (orderedCardIds.length === 0) return;
  await prisma.$executeRaw`
    UPDATE "ProjectCard" AS c
    SET "status" = ${status}::"ProjectCardStatus", "order" = (data.ord - 1)
    FROM unnest(${orderedCardIds}::text[]) WITH ORDINALITY AS data(id, ord)
    WHERE c.id = data.id AND c."projectId" = ${projectId}
  `;
  revalidatePath(`/pursuits/${pursuitId}/projects/${projectId}`);
}

// Starter Kanban cards from an assignment's pages.
type ProposedCard = { title: string; description?: string };

// Two calls driven by the browser: readAssignmentPages (one vision call, at
// most MAX_VISION_IMAGES pages) per chunk, then saveProposedCards once. One
// server call looping over every page timed out on long PDFs.
export async function readAssignmentPages(
  pursuitId: string,
  imageUrls: string[],
  firstPage: number,
  totalPages: number,
): Promise<{ error: string | null; cards: ProposedCard[] }> {
  const t = await getT();
  const { session } = await requireAccess(pursuitId);
  const budget = await aiBudget(session.user.id, session.user.email);
  const limited = await budget.check();
  if (limited) return { error: limited, cards: [] };

  if (imageUrls.length === 0) return { error: t("No hay páginas que leer"), cards: [] };
  if (imageUrls.length > MAX_VISION_IMAGES) {
    return { error: `At most ${MAX_VISION_IMAGES} pages per call`, cards: [] };
  }

  const lastPage = firstPage + imageUrls.length - 1;
  const pageRange =
    totalPages > imageUrls.length
      ? ` (pages ${firstPage}-${lastPage} of ${totalPages} — other pages are sent in separate calls, propose cards for ONLY what's visible here)`
      : "";
  const prompt = `The attached image(s) are pages from an assignment description ("enunciado")${pageRange}. Read them and break the assignment down into a short list of concrete to-do cards — one per distinct task/activity/section/deliverable it asks for. Each card's title should be short (a few words); the description can restate that specific task in a bit more detail.

Respond with ONLY a JSON object, no other text: {"cards": [{"title": "...", "description": "..."}, ...]}. Write in the same language as the assignment. Never invent tasks the assignment doesn't actually ask for — an empty {"cards": []} is fine if this page has none.`;

  try {
    const completion = await createJsonCompletion({
      model: VISION_MODEL,
      messages: [
        {
          role: "user",
          content: [
            { type: "text", text: prompt },
            ...imageUrls.map(
              (url): ChatCompletionContentPartImage => ({
                type: "image_url",
                image_url: { url },
              }),
            ),
          ],
        },
      ],
      response_format: { type: "json_object" },
      // Was 4000 — too tight for a page with several tasks: Groq's
      // json_object mode throws json_validate_failed when
      // max_completion_tokens cuts the response off mid-string.
      max_completion_tokens: 8000,
    });
    const text = completion.choices[0]?.message?.content;
    if (!text) return { error: t("La IA ha respondido vacío"), cards: [] };

    const parsed = parseJsonLoosely(text);
    const rawCards =
      parsed && typeof parsed === "object" && Array.isArray((parsed as { cards?: unknown }).cards)
        ? (parsed as { cards: unknown[] }).cards
        : [];
    const cards = rawCards.filter(
      (c): c is ProposedCard =>
        !!c && typeof c === "object" && typeof (c as { title?: unknown }).title === "string",
    );
    return { error: null, cards };
  } catch (err) {
    // Returned, not thrown — the client keeps reading the remaining
    // chunks so one bad page doesn't throw away every other page's cards.
    console.error(`readAssignmentPages: pages ${firstPage}-${lastPage} failed`, err);
    return { error: t("No se ha podido contactar con la IA. Inténtalo en unos minutos."), cards: [] };
  }
}

export async function saveProposedCards(
  pursuitId: string,
  projectId: string,
  proposed: ProposedCard[],
): Promise<{ error: string | null; count?: number }> {
  const t = await getT();
  const { session } = await requireAccess(pursuitId);
  const budget = await aiBudget(session.user.id, session.user.email);

  // requireAccess only proves access to the PURSUIT — make sure this
  // project actually belongs to it, or anyone could write cards into
  // another pursuit's board by passing its projectId.
  const project = await prisma.project.findFirst({
    where: { id: projectId, pursuitId },
    select: { id: true },
  });
  if (!project) return { error: t("Proyecto no encontrado") };

  // The cards come back from the browser, so they're re-validated here
  // rather than trusted as-is.
  const valid = proposed.filter(
    (c) => !!c && typeof c.title === "string" && c.title.trim() !== "",
  );

  // A thorough multi-page read can legitimately propose more cards than
  // a single short assignment — capped generously, but still bounded so
  // one odd document can't flood the board.
  const cards = valid.slice(0, 40);

  await budget.charge();

  if (cards.length === 0) {
    return { error: t("No he encontrado tareas ahí — prueba con una página más clara o añade tarjetas a mano") };
  }

  const top = await prisma.projectCard.findFirst({
    where: { projectId, status: "TODO" },
    orderBy: { order: "desc" },
    select: { order: true },
  });
  let nextOrder = (top?.order ?? -1) + 1;

  await prisma.projectCard.createMany({
    data: cards.map((c) => ({
      projectId,
      status: "TODO" as const,
      title: c.title.trim().slice(0, 200),
      description: typeof c.description === "string" ? c.description.slice(0, 2000) : null,
      order: nextOrder++,
    })),
  });

  revalidatePath(`/pursuits/${pursuitId}/projects/${projectId}`);
  return { error: null, count: cards.length };
}

// A .pptx (read to text in the browser) → a page in the current section,
// then Organize, so the summary appears with the original kept behind it.
export async function importSlides(
  pursuitId: string,
  sectionId: string | null,
  text: string,
): Promise<{ error: string | null }> {
  const t = await getT();
  const { session } = await requireAccess(pursuitId);
  const content = text.trim().slice(0, 60000);
  if (content.length < 20) return { error: t("No he encontrado texto en esas diapositivas") };
  const section = sectionId
    ? await prisma.pursuitContentSection.findFirst({ where: { id: sectionId, pursuitId }, select: { id: true } })
    : null;
  const dump = await prisma.brainDump.create({
    data: {
      pursuitId,
      authorId: session.user.id,
      content,
      lineAuthorIds: content.split("\n").map(() => session.user.id),
      sectionId: section?.id ?? null,
    },
  });
  await prisma.pursuit.update({ where: { id: pursuitId }, data: { lastTouchedAt: new Date() } });
  const organized = await organizeDumps(pursuitId, [dump.id]);
  revalidatePath(`/pursuits/${pursuitId}`);
  // The page exists either way; an Organize failure just means no summary yet.
  return { error: organized.error ? t("Diapositivas importadas, pero el resumen ha fallado: {0}", { 0: organized.error }) : null };
}

// A deck uploaded from the slide panel is also kept in this subject's
// Files, so it's one click away next time.
export async function saveSlideDeck(pursuitId: string, name: string, url: string, size: number, dumpId?: string) {
  await requireAccess(pursuitId);
  if (!/^https:\/\/[\w.-]+\.public\.blob\.vercel-storage\.com\//.test(url)) return null;
  const dump = dumpId ? await prisma.brainDump.findFirst({ where: { id: dumpId, pursuitId }, select: { id: true } }) : null;
  const a = await prisma.attachment.create({
    data: { pursuitId, dumpId: dump?.id ?? null, name: name.trim().slice(0, 200) || "Slides", url, size: Math.max(0, Math.round(size)) },
  });
  revalidatePath(`/pursuits/${pursuitId}`);
  return a.id;
}

// ─── Pages board ───────────────────────────────────────────────────────

// Moves a page (its raw dump and the note organized from it, together)
// to the end of a unit, or out of every unit with sectionId null.
export async function movePage(
  pursuitId: string,
  page: { dumpId: string | null; noteId: string | null },
  sectionId: string | null,
) {
  const { session } = await requireAccess(pursuitId);
  const section = sectionId
    ? await prisma.pursuitContentSection.findFirst({ where: { id: sectionId, pursuitId }, select: { id: true } })
    : null;
  const target = section?.id ?? null;
  const last = await prisma.brainDump.aggregate({ where: { pursuitId, sectionId: target }, _max: { sectionOrder: true } });
  const order = (last._max.sectionOrder ?? -1) + 1;
  await prisma.$transaction([
    ...(page.dumpId
      ? [prisma.brainDump.updateMany({ where: { id: page.dumpId, pursuitId }, data: { sectionId: target, sectionOrder: order } })]
      : []),
    ...(page.noteId
      ? [prisma.note.updateMany({ where: { id: page.noteId, pursuitId }, data: { sectionId: target, sectionOrder: order } })]
      : []),
  ]);
  mapLater(session.user.id, pursuitId, [target]);
  revalidatePath(`/pursuits/${pursuitId}`);
}

export async function setUnitClassroom(pursuitId: string, sectionId: string, unit: string | null) {
  await requireAccess(pursuitId);
  const clean = unit && /^UD\d{1,2}$/.test(unit) ? unit : null;
  await prisma.pursuitContentSection.updateMany({ where: { id: sectionId, pursuitId }, data: { classroomUnit: clean } });
  revalidatePath(`/pursuits/${pursuitId}`);
}

// "I already took this unit's exam": it counts as complete on the map. Its
// concepts stay as they are, so unmarking brings the real progress back.
export async function setUnitDone(pursuitId: string, sectionId: string, done: boolean) {
  await requireAccess(pursuitId);
  await prisma.pursuitContentSection.updateMany({ where: { id: sectionId, pursuitId }, data: { completedAt: done ? new Date() : null } });
  revalidatePath(`/pursuits/${pursuitId}`);
}

// Right-click a unit on the map → "Quitar del mapa": its concept maps (and
// the progress on them) go, and it stays off the map until added back.
export async function removeUnitFromMap(pursuitId: string, sectionId: string) {
  await requireAccess(pursuitId);
  const unit = await prisma.pursuitContentSection.findFirst({ where: { id: sectionId, pursuitId }, select: { id: true } });
  if (!unit) return;
  await prisma.$transaction([
    prisma.conceptMap.deleteMany({ where: { pursuitId, unitId: sectionId } }),
    prisma.pursuitContentSection.update({ where: { id: sectionId }, data: { offMap: true, completedAt: null } }),
  ]);
  revalidatePath(`/pursuits/${pursuitId}`);
}

// Right-click a unit's bubble in Repasar → "Eliminar burbuja": its exams
// (cards) and concept maps go, and it's off the map and the bubbles until
// added back from its column on the board.
export async function removeUnitBubble(pursuitId: string, sectionId: string) {
  await requireAccess(pursuitId);
  const unit = await prisma.pursuitContentSection.findFirst({ where: { id: sectionId, pursuitId }, select: { id: true } });
  if (!unit) return;
  await prisma.$transaction([
    prisma.flashcard.deleteMany({ where: { pursuitId, note: { sectionId } } }),
    prisma.conceptMap.deleteMany({ where: { pursuitId, unitId: sectionId } }),
    prisma.pursuitContentSection.update({ where: { id: sectionId }, data: { offMap: true, completedAt: null } }),
  ]);
  revalidatePath(`/pursuits/${pursuitId}`);
  revalidatePath("/review");
}

// The unit's map icon on the board: back on the map, made again from its
// notes (after the response: it calls the AI), so its exams start over.
export async function addUnitToMap(pursuitId: string, sectionId: string) {
  const { session } = await requireAccess(pursuitId);
  const done = await prisma.pursuitContentSection.updateMany({ where: { id: sectionId, pursuitId }, data: { offMap: false } });
  if (done.count === 0) return;
  mapLater(session.user.id, pursuitId, [sectionId]);
  revalidatePath(`/pursuits/${pursuitId}`);
}

// Right-click a unit on the map → "Reiniciar exámenes": every concept of the
// unit is new again (checks, attempts and feedback cleared) and the
// "already done" tick comes off. The concepts themselves stay.
export async function resetUnitExams(pursuitId: string, sectionId: string) {
  await requireAccess(pursuitId);
  await prisma.$transaction([
    prisma.concept.updateMany({ where: { map: { pursuitId, unitId: sectionId } }, data: { status: "NEW", statusAt: null, attempt: null, feedback: null } }),
    prisma.pursuitContentSection.updateMany({ where: { id: sectionId, pursuitId }, data: { completedAt: null } }),
  ]);
  revalidatePath(`/pursuits/${pursuitId}`);
}

export async function renameUnit(pursuitId: string, sectionId: string, name: string): Promise<{ error: string | null }> {
  const t = await getT();
  await requireAccess(pursuitId);
  const clean = name.trim().slice(0, 60);
  if (!clean) return { error: t("Ponle un nombre") };
  const taken = await prisma.pursuitContentSection.findFirst({
    where: { pursuitId, name: clean, id: { not: sectionId } },
    select: { id: true },
  });
  if (taken) return { error: t("Ya hay una unidad llamada \"{0}\"", { 0: clean }) };
  await prisma.pursuitContentSection.updateMany({ where: { id: sectionId, pursuitId }, data: { name: clean } });
  revalidatePath(`/pursuits/${pursuitId}`);
  return { error: null };
}

// ─── Folder layout ─────────────────────────────────────────────────────


export async function saveFolderBlocks(pursuitId: string, blocks: Partial<FolderBlock>[]) {
  await requireAccess(pursuitId);
  const clean = blocks
    .map(cleanFolderBlock)
    .filter((b): b is FolderBlock => b !== null)
    .slice(0, 20);
  await prisma.pursuit.update({ where: { id: pursuitId }, data: { blocks: clean } });
  revalidatePath(`/pursuits/${pursuitId}`);
}

// What this folder's groups are called ("Unidad", "Tema"…). Grouping for
// the first time also creates the first group.
export async function setGroupLabel(pursuitId: string, label: string): Promise<{ error: string | null }> {
  const t = await getT();
  await requireAccess(pursuitId);
  const clean = label.trim().slice(0, 24);
  if (!clean) return { error: t("Ponle un nombre") };
  await prisma.pursuit.update({ where: { id: pursuitId }, data: { groupLabel: clean } });
  const groups = await prisma.pursuitContentSection.count({ where: { pursuitId } });
  if (groups === 0) await prisma.pursuitContentSection.create({ data: { pursuitId, name: `${clean} 1`, order: 0 } });
  revalidatePath(`/pursuits/${pursuitId}`);
  return { error: null };
}

// Study tools (concept map, flashcards, review, challenges) on or off for one
// folder, e.g. a project you also want to study. Turning them on adds the
// Mapa and Repaso blocks; turning them off hides them (nothing is deleted).
export async function setFolderStudy(pursuitId: string, on: boolean) {
  await requireAccess(pursuitId);
  const p = await prisma.pursuit.findUnique({ where: { id: pursuitId }, select: { blocks: true, section: { select: { study: true } }, _count: { select: { projects: true } } } });
  if (!p) return;
  const current = folderBlocks(p.blocks, p.section?.study ?? true, p._count.projects > 0);
  const blocks = on ? [...current, ...(["map"] as const).filter((t) => !current.some((b) => b.type === t)).map((t) => ({ id: t, type: t }))] : current;
  await prisma.pursuit.update({ where: { id: pursuitId }, data: { study: on, blocks } });
  revalidatePath(`/pursuits/${pursuitId}`);
  revalidatePath("/pursuits", "layout");
}

export async function setFolderCover(pursuitId: string, cover: string) {
  await requireAccess(pursuitId);
  const { FOLDER_COVERS } = await import("@/lib/covers");
  if (!(cover in FOLDER_COVERS)) return;
  await prisma.pursuit.update({ where: { id: pursuitId }, data: { cover } });
  revalidatePath(`/pursuits/${pursuitId}`);
  revalidatePath("/pursuits");
}

// Selected text in a page -> a concept in that unit's map.
export async function addToMap(
  pursuitId: string,
  page: { dumpId: string | null; noteId: string | null },
  text: string,
): Promise<{ error: string | null; href?: string }> {
  const { session } = await requireAccess(pursuitId);
  const row = page.noteId
    ? await prisma.note.findFirst({ where: { id: page.noteId, pursuitId }, select: { sectionId: true } })
    : page.dumpId
      ? await prisma.brainDump.findFirst({ where: { id: page.dumpId, pursuitId }, select: { sectionId: true } })
      : null;
  const r = await addNamedConcept(session.user.id, pursuitId, { unitId: row?.sectionId ?? null }, text, true);
  return r.error === null ? { error: null, href: `/pursuits/${pursuitId}/learn/${r.mapId}?c=${r.conceptId}` } : { error: r.error };
}

// Right-click → rename on the board: the title is the first "# " line of
// both versions of the page.
export async function renamePage(pursuitId: string, page: { dumpId: string | null; noteId: string | null }, title: string): Promise<{ error: string | null }> {
  const t = await getT();
  await requireAccess(pursuitId);
  const clean = title.replace(/\s+/g, " ").trim().slice(0, 140);
  if (!clean) return { error: t("Escribe un título") };
  const [dump, note] = await Promise.all([
    page.dumpId ? prisma.brainDump.findFirst({ where: { id: page.dumpId, pursuitId }, select: { id: true, content: true } }) : null,
    page.noteId ? prisma.note.findFirst({ where: { id: page.noteId, pursuitId }, select: { id: true, content: true } }) : null,
  ]);
  if (!dump && !note) return { error: t("Página no encontrada") };
  await Promise.all([
    dump && prisma.brainDump.update({ where: { id: dump.id }, data: { content: withTitle(clean, splitTitle(dump.content).body) } }),
    note && prisma.note.update({ where: { id: note.id }, data: { content: withTitle(clean, splitTitle(note.content).body) } }),
  ]);
  revalidatePath(`/pursuits/${pursuitId}`);
  return { error: null };
}

// A slide (or the part of it you selected) → clean note text: only what
// it teaches, no header, footer, logo, school, course or slide number.
// The image is a JPEG data URL cropped in the browser.
export async function transcribeSlide(pursuitId: string, image: string): Promise<{ error: string | null; text?: string }> {
  const t = await getT();
  const { userId, session } = await requireAccess(pursuitId);
  const email = session.user?.email;
  if (!/^data:image\/(jpeg|png|webp);base64,/.test(image) || image.length > 6_000_000) return { error: t("Imagen no válida") };
  const budget = await aiBudget(userId, email);
  const limited = await budget.check();
  if (limited) return { error: limited };
  let content = "";
  try {
    const completion = await createJsonCompletion({
      model: VISION_MODEL,
      messages: [
        {
          role: "user",
          content: [
            {
              type: "text",
              text: `Transcribe this slide (or slide fragment) into a student's notes, smartly.
SKIP everything that isn't content: headers and footers, logos, school/teacher/course/subject names, dates, slide numbers, copyright, "índice"/navigation, decorative text.
KEEP the real content, faithfully and in its original language: titles, explanations, lists, tables, code, formulas. Describe a diagram or picture in one short line only if it carries meaning.
Write it in this plain-text note format:
- "# Title" / "## Subtitle" for headings (only if the fragment has one)
- "- item" for bullets (indent 2 spaces per level), "1. item" for numbered lists
- **bold** where the slide emphasises
- tables as "| a | b |" lines, one per row (first row = header)
- code as a block: a line "<java" (or the language), the code verbatim, then a line ">"
Respond with ONLY JSON: {"text": "..."}`,
            },
            { type: "image_url", image_url: { url: image } },
          ],
        },
      ],
      response_format: { type: "json_object" },
      max_completion_tokens: 4000,
    });
    const raw = completion.choices[0]?.message?.content ?? "";
    const parsed = parseJsonLoosely(raw) as { text?: unknown } | null;
    content = typeof parsed?.text === "string" ? parsed.text.trim() : "";
  } catch {
    return { error: t("No se ha podido contactar con la IA ahora mismo") };
  }
  if (!content) return { error: t("No he encontrado contenido en esa parte") };
  await budget.charge();
  return { error: null, text: content.slice(0, 20000) };
}

// ✦ again after editing the handwritten version: the AI finds what's new in
// it and adds only that to the organized note (under the right heading),
// leaving everything already there — your edits included — as it is.
export async function reorganizeDump(pursuitId: string, dumpId: string): Promise<{ error: string | null; content?: string; updatedAt?: string; added?: number }> {
  const t = await getT();
  const { session } = await requireAccess(pursuitId);
  const dump = await prisma.brainDump.findFirst({
    where: { id: dumpId, pursuitId },
    include: { notes: { orderBy: { createdAt: "asc" }, take: 1, select: { id: true, content: true } } },
  });
  const note = dump?.notes[0];
  if (!dump || !note) return { error: t("Página no encontrada") };
  const budget = await aiBudget(session.user.id, session.user.email);
  const limited = await budget.check();
  if (limited) return { error: limited };
  const data = (await askJson(
    `A student keeps two versions of a page: their HANDWRITTEN notes and an ORGANIZED note made from them earlier (which they may have edited since). They have added or changed things in the handwritten notes.

Find only the information in HANDWRITTEN that the ORGANIZED note does not have yet, and write it in the organized note's style. Do NOT rewrite, repeat or reorder anything already in ORGANIZED.
For each addition, "under" is the exact text of the ORGANIZED heading it belongs under (without the #), or null if it fits none — then it may start with its own "## " heading.
Use only these formats: "## " / "### " headings, "- " bullets (2 spaces per nesting level), "1. " numbered lists, "**bold**", "| a | b |" table rows, "! " callouts, code as a line "<lang", the code, then a line ">". Write in the notes' language.
If nothing is new, return {"additions": []}.
Respond with ONLY JSON: {"additions": [{"under": "heading or null", "text": "..."}]}

ORGANIZED:
${note.content.slice(0, 20000)}

HANDWRITTEN:
${(dump.content ?? "").slice(0, 20000)}`,
    { maxTokens: 6000 },
  )) as { additions?: unknown } | null;
  if (!data || !Array.isArray(data.additions)) return { error: t("No se ha podido contactar con la IA ahora mismo") };
  const additions = data.additions
    .map((a) => (a && typeof a === "object" ? (a as Record<string, unknown>) : {}))
    .map((a) => ({ under: typeof a.under === "string" && a.under.trim() ? a.under : null, text: typeof a.text === "string" ? a.text.slice(0, 8000) : "" }))
    .filter((a) => a.text.trim())
    .slice(0, 20);
  await budget.charge();
  const content = additions.length ? mergeAdditions(note.content, additions) : note.content;
  const [saved] = await prisma.$transaction([
    prisma.note.update({ where: { id: note.id }, data: { content }, select: { updatedAt: true } }),
    prisma.brainDump.update({ where: { id: dump.id }, data: { organizedAt: new Date() } }),
  ]);
  revalidatePath(`/pursuits/${pursuitId}`);
  return { error: null, content, updatedAt: saved.updatedAt.toISOString(), added: additions.length };
}

// A unit's pages in a new order (also when one was dragged in from another
// unit): each gets that unit and its position.
export async function reorderPages(pursuitId: string, sectionId: string | null, pages: { dumpId: string | null; noteId: string | null }[]) {
  const { session } = await requireAccess(pursuitId);
  const section = sectionId ? await prisma.pursuitContentSection.findFirst({ where: { id: sectionId, pursuitId }, select: { id: true } }) : null;
  const target = section?.id ?? null;
  await prisma.$transaction(
    pages.slice(0, 500).flatMap((p, i) => [
      ...(p.dumpId ? [prisma.brainDump.updateMany({ where: { id: p.dumpId, pursuitId }, data: { sectionId: target, sectionOrder: i } })] : []),
      ...(p.noteId ? [prisma.note.updateMany({ where: { id: p.noteId, pursuitId }, data: { sectionId: target, sectionOrder: i } })] : []),
    ]),
  );
  // A page dragged in from elsewhere: its concepts join this unit's map.
  mapLater(session.user.id, pursuitId, [target]);
  revalidatePath(`/pursuits/${pursuitId}`);
}

// "Elegir versión definitiva": the page keeps only `content` (the parts the
// student picked from their own notes and the organized one) and stops
// having two versions. The organized note goes away unless it also came
// from other pages (then this page just leaves it). Its flashcards stay.
export async function settleVersion(pursuitId: string, dumpId: string, content: string): Promise<{ error: string | null; updatedAt?: string }> {
  const t = await getT();
  await requireAccess(pursuitId);
  const text = content.trim();
  if (!text) return { error: t("Escribe algo primero") };
  const dump = await prisma.brainDump.findFirst({ where: { id: dumpId, pursuitId }, select: { id: true, notes: { select: { id: true, _count: { select: { sourceDumps: true } } } } } });
  if (!dump) return { error: t("Página no encontrada") };
  const images = Array.from(text.matchAll(/!\[image\]\(([^)]+)\)/g)).map((m) => m[1]);
  const now = new Date();
  await prisma.$transaction([
    prisma.brainDump.update({ where: { id: dumpId }, data: { content: text, images, processed: false, organizedAt: null, lineAuthorIds: [], updatedAt: now } }),
    ...dump.notes.map((n) =>
      n._count.sourceDumps <= 1 ? prisma.note.delete({ where: { id: n.id } }) : prisma.note.update({ where: { id: n.id }, data: { sourceDumps: { disconnect: { id: dumpId } } } }),
    ),
  ]);
  revalidatePath(`/pursuits/${pursuitId}`);
  revalidatePath(`/pursuits/${pursuitId}/dump/${dumpId}`);
  return { error: null, updatedAt: now.toISOString() };
}

// "Organizar de nuevo": a fresh organized version from the page as it is
// now. The old one is only removed once the new one exists, so a failed
// attempt (AI down, over the limit) leaves everything as it was.
export async function reorganizeFromScratch(pursuitId: string, dumpId: string): Promise<{ error: string | null }> {
  const t = await getT();
  await requireAccess(pursuitId);
  const old = await prisma.note.findMany({ where: { pursuitId, sourceDumps: { some: { id: dumpId } } }, select: { id: true, _count: { select: { sourceDumps: true } } } });
  await prisma.brainDump.updateMany({ where: { id: dumpId, pursuitId }, data: { processed: false } });
  const r = await organizeDumps(pursuitId, [dumpId]);
  if (r.error) {
    if (old.length) await prisma.brainDump.updateMany({ where: { id: dumpId, pursuitId }, data: { processed: true } });
    return r;
  }
  const fresh = await prisma.note.findFirst({ where: { pursuitId, sourceDumps: { some: { id: dumpId } }, id: { notIn: old.map((n) => n.id) } }, select: { id: true } });
  if (!fresh) return { error: t("Inténtalo de nuevo") };
  // Two clicks at once both get here: a note the other one already removed is fine.
  for (const n of old) {
    if (n._count.sourceDumps <= 1) await prisma.note.deleteMany({ where: { id: n.id } });
    else await prisma.note.update({ where: { id: n.id }, data: { sourceDumps: { disconnect: { id: dumpId } } } }).catch(() => null);
  }
  revalidatePath(`/pursuits/${pursuitId}/dump/${dumpId}`);
  return { error: null };
}

// "Test" on a page: a mixed exam (choice, true/false, gaps, match) on just this page (e.g. the topic
// written in class today), written by the AI from the page itself.
export async function makePageQuiz(pursuitId: string, dumpId: string): Promise<{ error: string | null; questions?: QuizQuestion[] }> {
  const t = await getT();
  const { session } = await requireAccess(pursuitId);
  const dump = await prisma.brainDump.findFirst({ where: { id: dumpId, pursuitId }, select: { content: true, notes: { take: 1, select: { content: true } } } });
  if (!dump) return { error: t("Página no encontrada") };
  // The organized version when there is one (cleaner), else the page.
  const text = (dump.notes[0]?.content || dump.content || "").trim();
  if (text.length < 80) return { error: t("Escribe un poco más en la página para poder hacer un quiz") };
  const { title, body } = splitTitle(text);
  const budget = await aiBudget(session.user.id, session.user.email);
  const limited = await budget.check();
  if (limited) return { error: limited };
  const questions = await writeConceptQuiz({ title: title ?? t("esta página"), explanation: body.slice(0, 2500), excerpt: null }, [], body, "Español", 8);
  if (questions.length < 3) return { error: t("No he podido escribir el test — inténtalo de nuevo") };
  await budget.charge();
  return { error: null, questions };
}

// "+ Página" → "Importar PDF": the PDF's text becomes a page, the AI turns
// it into notes straight away (and, as with any organized page, its key
// concepts go to the map).
export async function importPdfPage(pursuitId: string, sectionId: string | null, name: string, text: string): Promise<{ error: string | null; dumpId?: string }> {
  const t = await getT();
  const { session } = await requireAccess(pursuitId);
  // Without the reader's page marks ("[p3]").
  const body = text.replace(/\[p\d+\]\s*/g, "").trim().slice(0, 40000);
  if (body.length < 40) return { error: t("No he podido leer texto en ese PDF") };
  const section = sectionId ? await prisma.pursuitContentSection.findFirst({ where: { id: sectionId, pursuitId }, select: { id: true } }) : null;
  const title = name.replace(/\.pdf$/i, "").replace(/[_-]+/g, " ").trim().slice(0, 120) || "PDF";
  const content = `# ${title}\n\n${body}`;
  const dump = await prisma.brainDump.create({
    data: { pursuitId, authorId: session.user.id, content, lineAuthorIds: content.split("\n").map(() => session.user.id), sectionId: section?.id ?? null },
    select: { id: true },
  });
  const r = await organizeDumps(pursuitId, [dump.id]);
  // Even if the AI couldn't organize it now, the page with the text is there.
  return { error: r.error, dumpId: dump.id };
}

// Drag a unit's column sideways on the board: its new order.
export async function reorderUnits(pursuitId: string, ids: string[]) {
  await requireAccess(pursuitId);
  const own = new Set((await prisma.pursuitContentSection.findMany({ where: { pursuitId }, select: { id: true } })).map((s) => s.id));
  await prisma.$transaction(ids.filter((id) => own.has(id)).map((id, order) => prisma.pursuitContentSection.update({ where: { id }, data: { order } })));
  revalidatePath(`/pursuits/${pursuitId}`);
}
