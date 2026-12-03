import "server-only";
import { arr, askJson, obj, str } from "@/lib/ai";
import { excerptInSource } from "@/lib/internalize";
import { lengthGiveaway, parseQuiz, shuffleQuiz, type QuizQuestion } from "@/lib/conceptQuiz";

// Titles are shown as plain text: the model sometimes writes them in
// Markdown ("Qué es **open source**"), so drop bold/italic/code markers.
export const plainTitle = (s: string) =>
  s
    .replace(/\*\*|__|`/g, "")
    .replace(/(^|\s)[*_](\S[^*_]*?\S|\S)[*_](?=\s|$|[.,:;!?])/g, "$1$2")
    .replace(/\s+/g, " ")
    .trim();

export const MAX_SOURCE_CHARS = 60000;

export type DraftConcept = {
  key: string;
  title: string;
  summary: string;
  explanation: string;
  excerpt: string | null;
  excerptFrom: string | null;
  // How the notes write it, when it's really there.
  term: string | null;
};
export type Breakdown = {
  title: string;
  concepts: DraftConcept[];
  links: { from: string; to: string; label: string | null }[];
};

const RULES = (language: string) => `Rules:
- Write titles, summaries and explanations in ${language}. Keep code identifiers as they are.
- Explanations are for a curious learner and must be easy to scan: ONE short plain sentence, then 2-4 lines starting with "- " (each under ~15 words: what it does, how you use it, a tiny example). **bold** the 1-2 key terms (always two asterisks on each side, never one); put code in \`backticks\`. No long paragraphs.
- "excerpt" MUST be copied character-for-character from the source (max ~20 lines), or null. Never invent or edit code/text in an excerpt.
- "excerpt_from" is where the excerpt is (file path from the "=== FILE: ... ===" markers, page, or section), or null.
- Only describe what the source actually contains.`;

// What deserves to be a concept (the map is for the big ideas, not every
// word in the notes).
const CRITERIA = `What counts as a concept (be strict — fewer, bigger concepts):
- An idea the subject teaches that you could be asked to explain in an exam: a defined term, a method or technique, a principle, a process, a model, a type of something, a tool.
- When the notes list steps, phases, parts, criteria, attributes or examples under a heading or a lead-in (e.g. "Cómo se hace una prueba con usuarios: 1. Preparar 2. Explicar 3. Observar…", or "Usabilidad: eficacia, eficiencia, satisfacción…"), the concept is the WHOLE thing the heading names ("Prueba con usuarios", "Usabilidad"): its steps / parts go inside its explanation as the "- " lines. NEVER make each step, part or item its own concept.
- NOT concepts: everyday words (tarea, usuario, pantalla, persona), measurements, values and scales ("escala del 1 al 5", "tiempo empleado", "número de clics"), examples and anecdotes, and anything that is just one item of a list that belongs to a bigger concept.
- "term" names the concept as the notes write it — usually the heading or the defined word — never a common word.`;

// A term only counts if the notes really contain it (any case).
function termIn(term: string, source: string): string | null {
  return term.length >= 2 && source.toLowerCase().includes(term.toLowerCase()) ? term : null;
}

function readConcepts(data: Record<string, unknown>, source: string): DraftConcept[] {
  return arr(data.concepts)
    .map((c, i) => {
      const o = obj(c);
      const excerpt = str(o.excerpt, 3000);
      const real = excerpt && excerptInSource(excerpt, source);
      return {
        key: str(o.key, 60) || `c${i}`,
        title: plainTitle(str(o.title, 120)),
        summary: str(o.summary, 400),
        explanation: str(o.explanation, 3000),
        excerpt: real ? excerpt : null,
        excerptFrom: real ? str(o.excerpt_from, 200) || null : null,
        term: termIn(str(o.term, 80), source),
      };
    })
    .filter((c) => c.title && c.explanation);
}

export async function breakDown(source: string, language: string, hint: string): Promise<Breakdown | null> {
  const data = obj(
    await askJson(
      `Break the SOURCE below into the concepts someone needs to understand it — a map they can explore one concept at a time. ${hint}

Make 4-8 concepts: only the KEY ones, no sub-concepts or details (the student can add more later).

${CRITERIA} Order them as a learning path (foundations first). Each must be small enough to explain in a few sentences. Add links where one concept is needed to understand another ("needs") or they're closely related ("related").

${RULES(language)}

Respond with ONLY JSON:
{"title": "the topic in 1-3 words, no 'Mapa de', e.g. 'Bases de datos'",
 "concepts": [{"key": "short-id", "title": "...", "term": "the exact word or short phrase that names it, copied as written in the SOURCE", "summary": "one sentence", "explanation": "...", "excerpt": "verbatim or null", "excerpt_from": "... or null"}],
 "links": [{"from": "key", "to": "key", "label": "needs" | "related"}]}

SOURCE:
${source}`,
      { maxTokens: 12000 },
    ),
  );
  const concepts = readConcepts(data, source);
  if (concepts.length === 0) return null;
  const keys = new Set(concepts.map((c) => c.key));
  const links = arr(data.links)
    .map((l) => ({ from: str(obj(l).from, 60), to: str(obj(l).to, 60), label: str(obj(l).label, 30) || null }))
    .filter((l) => keys.has(l.from) && keys.has(l.to) && l.from !== l.to);
  return { title: plainTitle(str(data.title, 120)) || "Mapa de conceptos", concepts, links };
}

// A map grows with the notes: only the concepts in SOURCE that the map
// doesn't cover yet (0-8), linked to existing ones by title.
export async function newConcepts(source: string, existing: string[], language: string): Promise<{ concepts: Breakdown["concepts"]; links: { from: string; toTitle: string; label: string | null }[] } | null> {
  const data = obj(
    await askJson(
      `A concept map already has these concepts: ${existing.map((t) => `"${t}"`).join(", ")}.
From the SOURCE below (a student's notes), list ONLY the key concepts it covers that are NOT already in the map — not even as a step, part or detail of an existing one (0-4, usually 0-2; none is fine and often right).

${CRITERIA}

${RULES(language)}

Respond with ONLY JSON:
{"concepts": [{"key": "short-id", "title": "...", "term": "the exact word or short phrase that names it, copied as written in the SOURCE", "summary": "one sentence", "explanation": "...", "excerpt": "verbatim or null", "excerpt_from": "... or null"}],
 "links": [{"from": "new key", "to_title": "title of an existing concept", "label": "needs" | "related"}]}

SOURCE:
${source}`,
      { maxTokens: 8000 },
    ),
  );
  if (!data || typeof data !== "object") return null;
  const concepts = readConcepts(data, source);
  const keys = new Set(concepts.map((c) => c.key));
  const links = arr(data.links)
    .map((l) => ({ from: str(obj(l).from, 60), toTitle: plainTitle(str(obj(l).to_title, 120)), label: str(obj(l).label, 30) || null }))
    .filter((l) => keys.has(l.from) && existing.includes(l.toTitle));
  return { concepts, links };
}

// "Go deeper": split one concept into the smaller ideas inside it.
export async function deepen(
  concept: { title: string; explanation: string; excerpt: string | null },
  source: string,
  language: string,
): Promise<DraftConcept[]> {
  const data = obj(
    await askJson(
      `A learner wants to go deeper into the concept "${concept.title}":
${concept.explanation}
${concept.excerpt ? `\nRelevant part of the source:\n${concept.excerpt}\n` : ""}
Split it into 3-5 smaller sub-concepts that together explain it, ordered from simplest to hardest. Use the SOURCE for excerpts.

${RULES(language)}

Respond with ONLY JSON: {"concepts": [{"key": "...", "title": "...", "summary": "...", "explanation": "...", "excerpt": "verbatim or null", "excerpt_from": "... or null"}]}

SOURCE:
${source}`,
      { maxTokens: 6000 },
    ),
  );
  return readConcepts(data, source).slice(0, 6);
}

export async function answerQuestion(
  concept: { title: string; explanation: string; excerpt: string | null },
  question: string,
  source: string,
  language: string,
): Promise<string | null> {
  const data = obj(
    await askJson(
      `A learner is studying the concept "${concept.title}" (${concept.explanation}) and asks: "${question}"

Answer in ${language}, grounded in the SOURCE below, easy to scan: one short sentence that answers directly, then at most 3 lines starting with "- " (under ~15 words each; an everyday example if it helps). **bold** the key term (two asterisks on each side, never one); code in \`backticks\`. If the source doesn't cover it, start the answer with "[fuera]" and answer briefly from general knowledge — no other disclaimer.

Respond with ONLY JSON: {"answer": "..."}

SOURCE:
${source.slice(0, 30000)}`,
      { maxTokens: 2000 },
    ),
  );
  return str(data.answer, 3000) || null;
}

// A short exam on a concept (and what's inside it), grounded in the source.
export async function writeConceptQuiz(
  concept: { title: string; explanation: string; excerpt: string | null },
  inside: { title: string; explanation: string }[],
  source: string,
  language: string,
  count = 4,
  // Kahoot-style: every question has 4 short options (read at a glance).
  kahoot = false,
): Promise<QuizQuestion[]> {
  const parts = inside.map((c) => `- ${c.title}: ${c.explanation}`).join("\n");
  const data = obj(
    await askJson(
      `Write a quick check (${count} questions) checking whether a student understood "${concept.title}".
What it is: ${concept.explanation}
${parts ? `What it contains:\n${parts}\n` : ""}${concept.excerpt ? `Excerpt from the source:\n${concept.excerpt}\n` : ""}
${kahoot ? `Every question is "choice" (no other kind): 4 short options, at most 8 words each, read at a glance.
` : ""}Mix the question types — use each at least once:
- "choice": 4 options, exactly one right; wrong options must be plausible (common confusions a student really makes). All four about the same length and detail — write the right one SHORT and plain and give the wrong ones the same amount of detail, so length never gives it away; don't let only the right one echo the question's words
- "truefalse": a statement that is clearly true or clearly false per the material — make about half false
- "blank": a sentence with one or two gaps, each written as ___ ; "accepted" has ONE list per gap, in order, with that gap's key word or term (1-2 words, only what goes IN the gap — never words the sentence already has around it) and every reasonable way to write it (singular/plural, with or without article, the short form: e.g. ["sala del restaurante","sala","restaurante"])
- "match": 3-5 pairs to connect (term → definition, item → its role…)

Ask about the concept itself: what it is, what it's for, how it differs from close ones, when it applies, what happens if it's missing. Analogies, metaphors and examples in the material only help explain it: at most ONE question may touch one, and never ask which part of an analogy maps to what. Not trivia or exact wording. Each question checks something different. Everything must be answerable from the material. Write in ${language}. "why" is a one-sentence explanation shown after answering.

Respond with ONLY JSON:
{"questions": [
 {"kind":"choice","prompt":"...","options":["...","...","...","..."],"answer":0,"why":"..."},
 {"kind":"truefalse","prompt":"...","answer":false,"why":"..."},
 {"kind":"blank","prompt":"... ___ ... ___ ...","accepted":[["gap 1 answer","variant"],["gap 2 answer"]],"why":"..."},
 {"kind":"match","prompt":"...","pairs":[{"left":"...","right":"..."}],"why":"..."}
]}

SOURCE (for grounding):
${source.slice(0, 20000)}`,
      { maxTokens: 4000 },
    ),
  );
  return shuffleQuiz(await evenOptions(parseQuiz(data.questions), language));
}

// Multiple-choice questions whose right option stands out by length get
// their options rewritten to match (one short extra call, only when
// needed). A rewrite that changes which option is right, or still gives
// it away, is ignored and the question stays as it was.
async function evenOptions(qs: QuizQuestion[], language: string): Promise<QuizQuestion[]> {
  const bad = qs.flatMap((q, k) => (lengthGiveaway(q) && q.kind === "choice" ? [{ k, q }] : []));
  if (!bad.length) return qs;
  const data = obj(
    await askJson(
      `In these multiple-choice questions the right option is much longer (or shorter) than the wrong ones, so it's easy to guess. Rewrite the options so all 4 have about the same length (±15%) and detail: trim the right one to its essentials and give each wrong one plausible, specific detail of the same kind. Keep the same order and keep which option is right (index "answer"). Write in ${language}.

${JSON.stringify(bad.map(({ q }) => (q.kind === "choice" ? { prompt: q.prompt, options: q.options, answer: q.answer } : null)))}

Respond with ONLY JSON: {"questions": [{"options": ["...","...","...","..."]}]} — one entry per question, in the same order.`,
      { maxTokens: 1500 },
    ),
  );
  const fixed = arr(data.questions);
  const out = [...qs];
  bad.forEach(({ k, q }, i) => {
    if (q.kind !== "choice") return;
    const options = arr(obj(fixed[i]).options).map((o) => str(o, 200)).filter(Boolean);
    if (options.length !== q.options.length || new Set(options).size !== options.length) return;
    const next = { ...q, options };
    if (!lengthGiveaway(next)) out[k] = next;
  });
  return out;
}

// "Añadir al mapa": one concept the student names, explained from their
// notes (or briefly from general knowledge when the notes don't cover it).
export async function explainTerm(term: string, source: string, language: string): Promise<DraftConcept | null> {
  const data = obj(
    await askJson(
      `A student wants "${term}" added to the concept map of their notes. Find it in the SOURCE and explain it as one concept. If the source doesn't cover it, explain it briefly from general knowledge (excerpt null).

${RULES(language)}

Respond with ONLY JSON:
{"concepts": [{"key": "c", "title": "short name (as the student wrote it if it fits)", "term": "the exact word or short phrase, copied as written in the SOURCE, or null", "summary": "one sentence", "explanation": "...", "excerpt": "verbatim or null", "excerpt_from": "... or null"}]}

SOURCE:
${source.slice(0, 30000)}`,
      { maxTokens: 2500 },
    ),
  );
  return readConcepts(data, source)[0] ?? null;
}

// Cleaning an old map with today's criteria: which of its concepts are key
// (by number), and the grouping concepts that are missing (a heading whose
// steps were taken as separate concepts → one concept for the whole).
export async function pruneConcepts(
  concepts: { title: string; summary: string }[],
  source: string,
  language: string,
): Promise<{ keep: number[]; add: DraftConcept[] } | null> {
  const data = obj(
    await askJson(
      `A student's concept map was made with loose criteria and has too many concepts. Clean it with these criteria.

${CRITERIA}

The map's concepts, numbered:
${concepts.map((c, i) => `${i + 1}. ${c.title} — ${c.summary}`).join("\n")}

1. "keep": the numbers of the concepts that ARE real concepts by the criteria. Drop steps, parts, items of a list, everyday words, values and examples.
2. "add": the grouping concepts that are missing — when several dropped ones are the steps/parts of something the notes name (a heading), that whole thing as ONE concept (0-5; none is fine). Not if it's already kept.

${RULES(language)}

Respond with ONLY JSON:
{"keep": [1, 3], "add": [{"key": "short-id", "title": "...", "term": "the exact heading or word as written in the SOURCE", "summary": "one sentence", "explanation": "...", "excerpt": "verbatim or null", "excerpt_from": "... or null"}]}

SOURCE:
${source}`,
      { maxTokens: 6000 },
    ),
  );
  if (!data || !Array.isArray(data.keep)) return null;
  const keep = arr(data.keep)
    .map((n) => (typeof n === "number" ? n : Number(n)) - 1)
    .filter((n) => Number.isInteger(n) && n >= 0 && n < concepts.length);
  const add = readConcepts({ concepts: data.add }, source).slice(0, 5);
  return { keep, add };
}
