import { describe, expect, it } from "vitest";
import { cardsFor, cleanTopics, plainText } from "./topics";

describe("topics", () => {
  it("plainText drops markdown marks, images and code", () => {
    expect(plainText("## Title\n\n**Bold** and `code`\n- item\n![x](a.png)\n```js\nconst a = 1\n```\nend")).toBe("Title\n\nBold and code\nitem\n\nend");
  });
  it("cleanTopics keeps real titles, drops repeats, and only keeps a term that's in the text", () => {
    const text = "A @RestController class exposes endpoints and returns a ResponseEntity.";
    const topics = cleanTopics(
      [
        { title: "REST controllers", term: "@RestController", cards: 4 },
        { title: "rest controllers", term: "x", cards: 2 },
        { title: "Status", term: "not in the text", cards: 99 },
        { title: "", term: "ResponseEntity" },
        "junk",
      ],
      text,
    );
    expect(topics).toEqual([
      { id: "t0", title: "REST controllers", term: "@RestController", count: 4 },
      { id: "t1", title: "Status", term: null, count: 5 },
    ]);
  });
  it("cleanTopics gives 3 cards when the AI doesn't say and caps at 8 topics", () => {
    const many = Array.from({ length: 12 }, (_, i) => ({ title: `Topic ${i}` }));
    const out = cleanTopics(many, "text");
    expect(out).toHaveLength(8);
    expect(out[0].count).toBe(3);
  });
  it("cardsFor adds up the kept topics, capped per page", () => {
    expect(cardsFor([{ count: 3 }, { count: 4 }])).toBe(7);
    expect(cardsFor(Array.from({ length: 8 }, () => ({ count: 5 })))).toBe(24);
  });
});
