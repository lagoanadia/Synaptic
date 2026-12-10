import { parseJsonLoosely } from "@/lib/json";

export type OrganizeResult = { content: string; tags: string[] };

// AI text → note content + tags. Never throws; falls back to something renderable.
export function parseOrganizeResponse(rawText: string): OrganizeResult {
  const parsed = parseJsonLoosely(rawText);
  const obj =
    parsed !== null && typeof parsed === "object"
      ? (parsed as Record<string, unknown>)
      : {};

  const content = unescapeLines(unescapeFlat(
    typeof obj.content === "string" && obj.content.trim() !== ""
      ? obj.content
      : (parsed === null ? contentFromBrokenJson(rawText)?.trim() || rawText : rawText),
  ));

  const tags = Array.isArray(obj.tags)
    ? Array.from(
        new Set(
          obj.tags.filter(
            (t): t is string => typeof t === "string" && t.trim() !== "",
          ),
        ),
      )
    : [];

  return { content, tags };
}

// The answer cut off before its end (it wasn't valid JSON): the note's text
// is still there after "content": — take it, unescaping what it can.
export function contentFromBrokenJson(raw: string): string | null {
  const m = /"content"\s*:\s*"((?:[^"\\]|\\[\s\S])*)/.exec(raw);
  if (!m) return null;
  const body = m[1].replace(/\\(u[0-9a-fA-F]{0,3})?$/, "");
  try {
    return JSON.parse(`"${body}"`) as string;
  } catch {
    return body.replace(/\\n/g, "\n").replace(/\\t/g, "\t").replace(/\\"/g, '"').replace(/\\\\/g, "\\");
  }
}

// A note that came back on one line with "\n" written out (escaped twice):
// real line breaks.
export function unescapeFlat(text: string): string {
  // Mostly written-out "\n" (a real break here and there doesn't count).
  const written = (text.match(/\\n/g) ?? []).length;
  const real = (text.match(/\n/g) ?? []).length;
  if (written < 3 || written <= real * 2) return text;
  return text.replace(/\\r\\n|\\n/g, "\n").replace(/\\t/g, "\t").replace(/\\"/g, '"');
}

// Lines where the AI wrote some breaks out ("Pros y contras\\n- Uno\\n- Dos"),
// mixed with real ones: those written-out breaks become real, line by
// line. Code blocks keep theirs (a printed "\\n" there is code).
export function unescapeLines(text: string): string {
  if (!text.includes("\\n")) return text;
  let inCode = false;
  return text
    .split("\n")
    .map((line) => {
      const t = line.trim();
      if (/^(<[a-zA-Z0-9+#.]*|```[a-zA-Z0-9+#.]*)$/.test(t) && !inCode) {
        inCode = true;
        return line;
      }
      if (inCode) {
        if (t === ">" || t === "```") inCode = false;
        return line;
      }
      // Only where it reads as a break: before a list, heading, callout,
      // number, another break, or a new sentence.
      return /\\n(\s*([-*•!#>|]|\d+\.|[a-z]\.|\\n|[A-ZÁÉÍÓÚ¿¡]))/.test(line) ? line.replace(/\\n/g, "\n") : line;
    })
    .join("\n");
}
