import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
vi.mock("@/auth", () => ({ auth: async () => null }));
vi.mock("@/lib/prisma", () => ({ prisma: {} }));
vi.mock("@/lib/groq", () => ({ groq: {} }));
import { splitMaterial } from "@/lib/organize";

describe("splitMaterial", () => {
  it("cuts a long page at its headings into parts that fit", () => {
    const section = (h: string) => `## ${h}\n` + "Una frase de apuntes bastante larga para llenar. ".repeat(40);
    const text = ["# Título", ...["A", "B", "C", "D", "E"].map(section)].join("\n");
    const parts = splitMaterial(text, 6000);
    expect(parts.length).toBeGreaterThan(1);
    expect(parts.every((p) => p.length <= 6400)).toBe(true);
    expect(parts.join("\n")).toBe(text);
    expect(parts.slice(1).every((p) => p.startsWith("## "))).toBe(true);
  });
  it("keeps a short page whole", () => {
    expect(splitMaterial("# T\nhola", 6000)).toEqual(["# T\nhola"]);
  });
});
