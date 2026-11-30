// A pasted screenshot read by the AI comes back as note text (# titles, - and
// 1. lists, | tables |, <code> blocks). Before it replaces the image the
// student sees what it was recognised as and can paste it as another kind —
// the same choice a selection out of a PDF gives (lib/pdfSelection).

export type Kind = "auto" | "text" | "title" | "list" | "table";

type Block =
  | { t: "h" | "text"; text: string }
  | { t: "bullet" | "numbered"; items: string[] }
  | { t: "table"; rows: string[][] }
  | { t: "code"; lines: string[] };

const HEADING = /^\s*#{1,3}\s+(.*\S)\s*$/;
const BULLET = /^\s*[-*•]\s+(.*\S)\s*$/;
const NUMBERED = /^\s*\d+[.)]\s+(.*\S)\s*$/;
const ROW = /^\s*\|(.*)\|\s*$/;
const SEPARATOR = /^[\s|:-]+$/;

// The text as blocks, in order.
export function blocksOf(text: string): Block[] {
  const out: Block[] = [];
  const lines = text.replace(/\r/g, "").split("\n");
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    if (!l.trim()) continue;
    const last = out[out.length - 1];
    // "<java" … ">" is a code block.
    if (/^<[\w+#.-]*\s*$/.test(l.trim())) {
      const code: string[] = [];
      for (i++; i < lines.length && lines[i].trim() !== ">"; i++) code.push(lines[i]);
      out.push({ t: "code", lines: code });
      continue;
    }
    let m: RegExpExecArray | null;
    if ((m = HEADING.exec(l))) out.push({ t: "h", text: m[1] });
    else if ((m = BULLET.exec(l))) last?.t === "bullet" ? last.items.push(m[1]) : out.push({ t: "bullet", items: [m[1]] });
    else if ((m = NUMBERED.exec(l))) last?.t === "numbered" ? last.items.push(m[1]) : out.push({ t: "numbered", items: [m[1]] });
    else if ((m = ROW.exec(l))) {
      if (SEPARATOR.test(m[1])) continue;
      const row = m[1].split("|").map((c) => c.trim());
      last?.t === "table" ? last.rows.push(row) : out.push({ t: "table", rows: [row] });
    } else out.push({ t: "text", text: l.trim() });
  }
  return out;
}

// What it was recognised as, as the app's own words (to be translated).
const LABEL: Record<Block["t"], string> = { h: "Título", text: "Texto", bullet: "Lista", numbered: "Lista numerada", table: "Tabla", code: "Código" };
export function recognisedAs(text: string): string[] {
  return [...new Set(blocksOf(text).map((b) => LABEL[b.t]))].slice(0, 4);
}

// Every piece as plain lines (no markers): titles, items, table rows, code.
export function plainLines(text: string): string[] {
  return blocksOf(text).flatMap((b) => {
    switch (b.t) {
      case "h":
      case "text":
        return [b.text];
      case "bullet":
      case "numbered":
        return b.items;
      case "table":
        return b.rows.map((r) => r.filter(Boolean).join(" · "));
      case "code":
        return b.lines;
    }
  });
}

// Lines that split into the same number (≥ 2) of columns: tab, 2+ spaces, " | " or "key: value".
function columns(lines: string[]): string[][] | null {
  for (const re of [/\t| {2,}| \| /, /:\s+/]) {
    const rows = lines.map((l) => l.split(re).map((c) => c.trim()).filter(Boolean));
    const w = Math.max(...rows.map((r) => r.length));
    if (lines.length >= 2 && w >= 2 && rows.filter((r) => r.length >= 2).length >= lines.length / 2) return rows.map((r) => (r.length >= 2 ? r : [r.join(" "), ""]));
  }
  return null;
}

// The text pasted as one chosen kind; null when it can't be (a table out of lines with no columns).
export function reformat(text: string, kind: Kind): string | null {
  if (kind === "auto") return text;
  const lines = plainLines(text);
  if (lines.length === 0) return null;
  if (kind === "text") return lines.join("\n\n");
  if (kind === "title") return `## ${lines.join(" ")}`;
  if (kind === "list") {
    const blocks = blocksOf(text);
    const numbered = blocks.filter((b) => b.t === "numbered").length > blocks.filter((b) => b.t === "bullet").length;
    return lines.map((l, i) => (numbered ? `${i + 1}. ${l}` : `- ${l}`)).join("\n");
  }
  // table: its own, or columns found in the lines
  if (blocksOf(text).some((b) => b.t === "table")) return text;
  const rows = columns(lines);
  return rows ? rows.map((r) => `| ${r.join(" | ")} |`).join("\n") : null;
}

// The kinds worth offering: the table only if the text can be one.
export const kindsFor = (text: string): Kind[] => (["auto", "text", "title", "list", "table"] as Kind[]).filter((k) => k !== "table" || reformat(text, "table") !== null);

// A short look at what will be pasted (first lines, no markers).
export const preview = (text: string, lines = 3) => plainLines(text).slice(0, lines).join(" · ").slice(0, 220);
