import "server-only";
import { groq } from "@/lib/groq";
import type { ChatCompletionCreateParamsNonStreaming } from "groq-sdk/resources/chat/completions";
import { parseJsonLoosely } from "@/lib/json";
import { getLang } from "@/lib/i18n/server";

// The Groq models the app uses, in one place. If one gets dropped from
// Groq's free tier (it's happened), this is the only line to change.
// The vision model's image cap lives in visionLimits.ts.
export const TEXT_MODEL = "openai/gpt-oss-120b";
export const VISION_MODEL = "qwen/qwen3.8-27b";
// Tried in order when the main text model is over its limit (Groq limits
// each model on its own, e.g. 200K tokens a day) or down, so the AI doesn't
// just stop working. Only models open to the free/developer tier: Llama
// 3.3 70B went Enterprise-only and started answering 404.
export const FALLBACK_MODELS = ["openai/gpt-oss-20b", VISION_MODEL];

// Everything the AI writes for the user is in the app's language (the
// ES/EN/DE picker), unless a prompt explicitly asks for another one (e.g. a
// concept map the user chose to have explained in English).
const LANGUAGE_NAME = { es: "Spanish from Spain (tú, natural and clear)", en: "English (natural and clear)", de: "German (du, natural and clear)" } as const;
export async function userLanguage(): Promise<string> {
  try {
    return LANGUAGE_NAME[await getLang()];
  } catch {
    return LANGUAGE_NAME.es; // outside a request (scripts, cron)
  }
}
export async function languageRule(): Promise<string> {
  return `The user's language is ${await userLanguage()}. Write every text meant for the user in it, unless the instructions explicitly ask for another language. Keep code, identifiers, technical terms and quotes in their original form.`;
}

// Groq's JSON mode occasionally rejects its own output
// ("json_validate_failed") — a one-off sampling hiccup that a second
// identical attempt usually doesn't repeat. One retry, then give up.
export async function createJsonCompletion(params: ChatCompletionCreateParamsNonStreaming) {
  params = { ...params, messages: [{ role: "system", content: await languageRule() }, ...params.messages] };
  return chat(params);
}

// A chat completion that tries again once, and on a limit (429) or an
// outage (5xx) of the main text model goes to the fallback model. Each
// failure is logged with Groq's own reason, so it can be told apart.
export async function chat(params: ChatCompletionCreateParamsNonStreaming) {
  try {
    return await groq.chat.completions.create(params);
  } catch (err) {
    const status = (err as { status?: number }).status ?? 0;
    console.error("Groq failed", params.model, status, err instanceof Error ? err.message : err);
    // "Request too large … Limit 8000, Requested 13312": Groq counts the
    // room kept for the answer against the per-minute limit. Once more
    // with a shorter answer that fits, if there's room for a useful one.
    const smaller = fitToLimit(params, err);
    if (smaller) {
      try {
        return await groq.chat.completions.create(smaller);
      } catch (err2) {
        console.error("Groq failed (shorter answer)", params.model, (err2 as { status?: number }).status, err2 instanceof Error ? err2.message : err2);
        err = err2;
      }
    }
    const limited = status === 429 || status >= 500 || status === 404;
    if (limited && params.model === TEXT_MODEL) {
      let last: unknown = err;
      for (const model of FALLBACK_MODELS) {
        try {
          return await groq.chat.completions.create({ ...params, model });
        } catch (err2) {
          last = err2;
          console.error("Groq fallback failed", model, (err2 as { status?: number }).status, err2 instanceof Error ? err2.message : err2);
        }
      }
      throw last;
    }
    // A one-off hiccup (e.g. JSON mode rejecting its own output): once more.
    return await groq.chat.completions.create(params);
  }
}

// From a "Request too large" answer, the same request asking for a shorter
// answer that fits the per-minute limit; null when that's not the problem
// or there's no room left for a useful answer (the input alone is too big).
export function fitToLimit(params: ChatCompletionCreateParamsNonStreaming, err: unknown): ChatCompletionCreateParamsNonStreaming | null {
  const msg = err instanceof Error ? err.message : String(err);
  const m = /Limit (\d+), Requested (\d+)/.exec(msg);
  if (!m || !/too large|exceed/i.test(msg)) return null;
  const [limit, requested] = [Number(m[1]), Number(m[2])];
  const asked = params.max_completion_tokens ?? params.max_tokens ?? 0;
  // An output-only limit (OTPM, ~1,000): an answer that short would cut a
  // note in half, so no retry there (organize goes in parts instead).
  if (/output tokens per minute/i.test(msg)) return null;
  const room = asked ? asked - (requested - limit) - 100 : 0;
  if (room < 600 || (asked && room >= asked)) return null;
  return { ...params, max_completion_tokens: room, max_tokens: undefined };
}

// One-shot "send this prompt, get parsed JSON back". Returns null on any
// failure (network, empty answer, unparseable JSON) so callers decide
// their own fallback instead of wrapping every call in try/catch.
export async function askJson(
  prompt: string,
  opts: { maxTokens?: number; system?: string } = {},
): Promise<unknown | null> {
  try {
    const completion = await createJsonCompletion({
      model: TEXT_MODEL,
      messages: [
        ...(opts.system ? [{ role: "system" as const, content: opts.system }] : []),
        { role: "user" as const, content: prompt },
      ],
      response_format: { type: "json_object" },
      max_completion_tokens: opts.maxTokens ?? 8000,
    });
    const text = completion.choices[0]?.message?.content;
    return text ? parseJsonLoosely(text) : null;
  } catch (err) {
    console.error("askJson failed", err);
    return null;
  }
}

// Small typed readers for AI JSON, which never matches the requested
// shape 100% of the time.
export const str = (v: unknown, max = 4000): string =>
  typeof v === "string" ? v.trim().slice(0, max) : "";
export const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
export const obj = (v: unknown): Record<string, unknown> =>
  v !== null && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
