// Topics in a note, for the "Creating cards / exams" window: the AI lists
// what a page is about, the student keeps or drops each one, and cards are
// written only on what's kept. Pure helpers, shared with the tests.

export type Topic = {
  id: string;
  title: string;
  // The word or phrase as the note writes it (to underline it), when it's really there.
  term: string | null;
  // About how many cards (or exam questions) it's worth.
  count: number;
};
export type TopicPage = { id: string; title: string; text: string; topics: Topic[] };

export const MAX_TOPICS_PER_PAGE = 8;
export const MAX_PAGES = 8;
export const MAX_CARDS_PER_TOPIC = 5;
// All cards one page can get, whatever the topics add up to.
export const MAX_CARDS_PER_PAGE = 24;

// A note's text as plain paragraphs: no markdown marks, images or code fences.
export function plainText(content: string, max = 6000): string {
  return content
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/^\s{0,3}#{1,6}\s+/gm, "")
    .replace(/^\s*>\s?/gm, "")
    .replace(/^\s*(?:[-*•]|\d+[.)])\s+/gm, "")
    .replace(/(\*\*|__|`)/g, "")
    .replace(/[ \t]+/g, " ")
    .replace(/ ?\n ?/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
    .slice(0, max);
}

const clampCount = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? Math.max(1, Math.min(MAX_CARDS_PER_TOPIC, Math.round(v))) : 3);

// What the AI sent back → valid topics: a title each, no repeats, a term only
// if the text really has it, a sensible number of cards.
export function cleanTopics(raw: unknown, text: string): Topic[] {
  const list = Array.isArray(raw) ? raw : [];
  const lower = text.toLowerCase();
  const seen = new Set<string>();
  const out: Topic[] = [];
  for (const r of list) {
    if (!r || typeof r !== "object") continue;
    const o = r as Record<string, unknown>;
    const title = typeof o.title === "string" ? o.title.replace(/\s+/g, " ").trim().slice(0, 60) : "";
    if (title.length < 2 || seen.has(title.toLowerCase())) continue;
    seen.add(title.toLowerCase());
    const term = typeof o.term === "string" ? o.term.replace(/\s+/g, " ").trim().slice(0, 80) : "";
    out.push({ id: `t${out.length}`, title, term: term.length >= 2 && lower.includes(term.toLowerCase()) ? term : null, count: clampCount(o.cards) });
    if (out.length >= MAX_TOPICS_PER_PAGE) break;
  }
  return out;
}

// How many cards the kept topics add up to (per page, capped).
export const cardsFor = (topics: Pick<Topic, "count">[]) => Math.min(MAX_CARDS_PER_PAGE, topics.reduce((n, t) => n + t.count, 0));
