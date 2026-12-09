import type { JSONContent } from "@tiptap/core";
import { COLS_CLOSE, COLS_NEXT, COLS_OPEN, colsWidths, calloutPrefix, parseNoteBlocks, pdfMarker, type InlineNode, type ListBlock, type NoteBlock } from "@/lib/text";

// Stored text format (lib/text.ts shortcuts) ⇄ the editor's document tree.
// Storage is unchanged; only editing is visual.

// ─── text → editor ─────────────────────────────────────────────────────

function inlineToNodes(inline: InlineNode[]): JSONContent[] {
  const out: JSONContent[] = [];
  for (const node of inline) {
    if (node.type === "link") {
      if (node.text) out.push({ type: "text", text: node.text, marks: [{ type: "link", attrs: { href: node.url } }] });
      continue;
    }
    const marks =
      node.type === "color" ? [{ type: "textColor", attrs: { color: node.color } }, ...(node.bold ? [{ type: "bold" }] : []), ...(node.code ? [{ type: "code" }] : [])] : node.type === "bold" ? [{ type: "bold" }] : node.type === "italic" ? [{ type: "italic" }] : node.type === "underline" ? [{ type: "underline" }] : node.type === "code" ? [{ type: "code" }] : undefined;
    // A line break inside a paragraph is a hard break in the editor.
    node.value.split("\n").forEach((part, i) => {
      if (i > 0) out.push({ type: "hardBreak" });
      if (part) out.push(marks ? { type: "text", text: part, marks } : { type: "text", text: part });
    });
  }
  return out;
}

const para = (inline: InlineNode[], indent = 0): JSONContent => {
  const content = inlineToNodes(inline);
  const attrs = indent ? { attrs: { indent } } : {};
  return content.length ? { type: "paragraph", ...attrs, content } : { type: "paragraph", ...attrs };
};

function listToNode(list: ListBlock): JSONContent {
  return {
    type: list.type === "bulletList" ? "bulletList" : "orderedList",
    ...(list.type === "letteredList" ? { attrs: { kind: "alpha" } } : list.type === "numberedList" && list.start ? { attrs: { start: list.start } } : {}),
    content: list.items.map((item) => ({
      type: "listItem",
      content: [para(item.inline), ...item.children.map(listToNode)],
    })),
  };
}

function blockToNode(b: NoteBlock): JSONContent {
  switch (b.type) {
    case "heading":
      return { type: "heading", attrs: { level: b.level }, content: inlineToNodes(b.inline) };
    case "callout":
      return {
        type: "blockquote",
        attrs: { emoji: b.emoji ?? null, color: b.color ?? null },
        // More than one line: its lists, paragraphs and code, as blocks.
        content: b.body ? (parseNoteBlocks(b.body).map(blockToNode).filter((n) => n.type !== "blockquote") as JSONContent[]) : [para(b.inline)],
      };
    case "bulletList":
    case "numberedList":
    case "letteredList":
      return listToNode(b);
    case "image":
      return { type: "image", attrs: { src: b.url } };
    case "pdf":
      return { type: "pdfCard", attrs: { src: b.url, title: b.title, cover: b.cover } };
    case "codeBlock":
      return {
        type: "codeBlock",
        attrs: { language: b.language || null },
        ...(b.code ? { content: [{ type: "text", text: b.code }] } : {}),
      };
    case "table": {
      const width = (k: number) => b.widths?.[k] ?? null;
      const row = (cells: InlineNode[][], cellType: string): JSONContent => ({
        type: "tableRow",
        content: cells.map((c, k) => ({ type: cellType, ...(width(k) ? { attrs: { colwidth: [width(k)] } } : {}), content: [para(c)] })),
      });
      return {
        type: "table",
        content: [...(b.header.length ? [row(b.header, "tableHeader")] : []), ...b.rows.map((r) => row(r, "tableCell"))],
      };
    }
    case "paragraph":
      return para(b.inline, b.indent ?? 0);
    case "divider":
      return { type: "horizontalRule" };
    case "columns":
      return { type: "columns", ...(b.widths ? { attrs: { w: b.widths.join(":") } } : {}), content: b.cols.map((c) => ({ type: "column", content: c.length ? c.map(blockToNode) : [{ type: "paragraph" }] })) };
  }
}

export function textToDoc(text: string): JSONContent {
  const content = parseNoteBlocks(text ?? "").map(blockToNode);
  return { type: "doc", content: content.length ? content : [{ type: "paragraph" }] };
}

// ─── editor → text ─────────────────────────────────────────────────────

type Mark = { type: string; attrs?: Record<string, unknown> };

function inlineToText(nodes: JSONContent[] = []): string {
  return nodes
    .map((n) => {
      if (n.type === "hardBreak") return "\n";
      if (n.type !== "text" || !n.text) return "";
      const marks = (n.marks ?? []) as Mark[];
      const has = (t: string) => marks.some((m) => m.type === t);
      // The stored format can't nest marks, so the strongest one wins.
      const link = marks.find((m) => m.type === "link");
      if (link) return `[${n.text}](${String(link.attrs?.href ?? "")})`;
      const color = marks.find((m) => m.type === "textColor");
      if (color && n.text.trim()) return `{c${Number(color.attrs?.color) || 0}}${has("code") ? `\`${n.text}\`` : has("bold") ? `**${n.text}**` : n.text}{/c}`;
      if (has("bold")) return `**${n.text}**`;
      if (has("underline")) return `__${n.text}__`;
      if (has("italic")) return `*${n.text}*`;
      if (has("code")) return `\`${n.text}\``;
      return n.text;
    })
    .join("");
}

// The first paragraph of a list item / cell / callout as one line of text.
const firstLine = (n: JSONContent) =>
  inlineToText((n.content ?? []).find((c) => c.type === "paragraph")?.content).replace(/\n/g, " ");

// An item's text keeps its line breaks (Shift+Enter): the extra lines go
// under it, indented, so they stay part of the item.
const itemText = (item: JSONContent, pad: string) =>
  (item.content ?? [])
    .filter((c) => c.type === "paragraph")
    .map((c) => inlineToText(c.content))
    .join("\n")
    .split("\n")
    .map((line, i) => (i ? `${pad}${line}` : line))
    .join("\n");

function listToText(list: JSONContent, indent: number): string {
  const alpha = list.type === "orderedList" && list.attrs?.kind === "alpha";
  const start = Number(list.attrs?.start) || 1;
  return (list.content ?? [])
    .map((item, i) => {
      const marker =
        list.type === "bulletList" ? "-" : alpha ? `${String.fromCharCode(97 + (i % 26))}.` : `${start + i}.`;
      const nested = (item.content ?? [])
        .filter((c) => c.type === "bulletList" || c.type === "orderedList")
        .map((c) => listToText(c, indent + 2));
      return [`${" ".repeat(indent)}${marker} ${itemText(item, " ".repeat(indent + marker.length + 1))}`, ...nested].join("\n");
    })
    .join("\n");
}

function nodeToText(n: JSONContent): string {
  switch (n.type) {
    case "heading":
      return `${"#".repeat(Number(n.attrs?.level ?? 1))} ${inlineToText(n.content).replace(/\n/g, " ")}`;
    case "paragraph": {
      // Each Tab level is two leading spaces (lib/text.ts reads them back).
      const text = inlineToText(n.content);
      const indent = Math.min(8, Number(n.attrs?.indent) || 0);
      return indent && text ? "  ".repeat(indent) + text : text;
    }
    case "blockquote": {
      // Everything inside, not just plain paragraphs (a list or code in a
      // callout used to be dropped on save). First line carries the look;
      // the rest go on "!" lines right under it.
      const lines = (n.content ?? []).flatMap((c) => (c.type === "paragraph" ? inlineToText(c.content).split("\n") : nodeToText(c).split("\n"))).filter((l, k, all) => l.trim() || (k > 0 && k < all.length - 1));
      if (!lines.length) return "";
      const prefix = calloutPrefix(n.attrs?.emoji ? String(n.attrs.emoji) : undefined, n.attrs?.color ? String(n.attrs.color) : undefined);
      return lines.map((line, k) => (k === 0 ? `${prefix}${line}` : `! ${line}`.trimEnd())).join("\n");
    }
    case "bulletList":
    case "orderedList":
      return listToText(n, 0);
    case "image":
      return n.attrs?.src ? `![image](${String(n.attrs.src)})` : "";
    case "pdfCard":
      return n.attrs?.src ? pdfMarker(String(n.attrs.src), String(n.attrs.title ?? ""), String(n.attrs.cover ?? "")) : "";
    case "codeBlock": {
      const code = (n.content ?? []).map((c) => c.text ?? "").join("");
      return `<${String(n.attrs?.language ?? "")}\n${code}\n>`;
    }
    case "table": {
      const rows = n.content ?? [];
      const lines = rows.map((row) => `| ${(row.content ?? []).map((cell) => firstLine(cell).replace(/\|/g, "/")).join(" | ")} |`);
      // No header row: a "| --- |" line first says so.
      const headed = rows[0]?.content?.some((cell) => cell.type === "tableHeader");
      const cols = rows[0]?.content?.length ?? 0;
      // Columns resized by hand keep their width ("|~120|~|").
      const widths = (rows[0]?.content ?? []).map((cell) => {
        const w = (cell.attrs?.colwidth as number[] | null | undefined)?.[0];
        return typeof w === "number" && w > 0 ? Math.round(w) : null;
      });
      const widthLine = widths.some((w) => w) ? [`|${widths.map((w) => `~${w ?? ""}`).join("|")}|`] : [];
      return [...widthLine, ...(headed || !cols ? [] : [`| ${Array(cols).fill("---").join(" | ")} |`]), ...lines].join("\n");
    }
    case "horizontalRule":
      return "---";
    case "columns":
      return [colsWidths(n.attrs?.w, n.content?.length ?? 0) ? `${COLS_OPEN} ${String(n.attrs?.w)}` : COLS_OPEN, (n.content ?? []).map((col) => blocksToText(col.content ?? [])).join(`\n${COLS_NEXT}\n`), COLS_CLOSE].join("\n");
    default:
      return inlineToText(n.content);
  }
}

export function docToText(doc: JSONContent): string {
  return blocksToText(doc.content ?? []);
}

function blocksToText(nodes: JSONContent[]): string {
  return nodes
    .map(nodeToText)
    .filter((block, i, all) => block !== "" || (i > 0 && all[i - 1] !== ""))
    .join("\n\n")
    .replace(/\n{3,}/g, "\n\n")
    // Not trimStart: an indented first paragraph keeps its leading spaces.
    .replace(/^\n+/, "")
    .trimEnd();
}
