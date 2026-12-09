import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
vi.mock("@/lib/groq", () => ({ groq: {} }));
vi.mock("@/lib/i18n/server", () => ({ getLang: async () => "es" }));
import { fitToLimit } from "./ai";

const p = { model: "openai/gpt-oss-120b", messages: [], max_completion_tokens: 12000 };
describe("fitToLimit", () => {
  it("asks for a shorter answer that fits the per-minute limit", () => {
    const err = new Error('413 Request too large for model on tokens per minute (TPM): Limit 8000, Requested 13312, please reduce');
    expect(fitToLimit(p, err)?.max_completion_tokens).toBe(12000 - 5312 - 100);
  });
  it("uses the output limit when that's the problem", () => {
    const err = new Error("Request too large on output tokens per minute (OTPM): Limit 1000, Requested 2317. The request's expected output tokens exceed");
    expect(fitToLimit({ ...p, max_completion_tokens: 2317 }, err)?.max_completion_tokens).toBe(950);
  });
  it("gives up when the input alone is too big", () => {
    const err = new Error("Request too large: Limit 8000, Requested 20000");
    expect(fitToLimit(p, err)).toBeNull();
  });
  it("leaves other errors alone", () => {
    expect(fitToLimit(p, new Error("500 internal"))).toBeNull();
  });
});
