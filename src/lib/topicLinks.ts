// Connections for the concept map from the notes themselves: concepts that
// appear under the same heading (or on the same page, when it has none)
// belong to the same topic, so they're linked. The concept the heading is
// about is the hub; otherwise the first one mentioned. Pure.

const norm = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9@#+.]+/g, " ")
    // A full stop ends a sentence, not a name ("@PathVariable." → "@pathvariable").
    .replace(/\.+(?= |$)/g, "")
    .trim();

// What to look for in the text: the term as written in the notes, the
// title, and the title without its "(…)" note ("Volumen (Docker)" → "volumen").
function needles(c: { title: string; term?: string | null }): string[] {
  const out = [c.term, c.title, c.title.replace(/\s*\(.*?\)\s*/g, " ")].filter(Boolean).map((x) => norm(x!));
  return [...new Set(out)].filter((x) => x.length >= 3);
}

type Topic = { heading: string; text: string };

export function topicsOf(source: string): Topic[] {
  const out: Topic[] = [];
  for (const page of source.split(/\n-{3,}\n/)) {
    let cur: Topic | null = null;
    for (const line of page.split("\n")) {
      const h = /^#{1,3}\s+(.*)$/.exec(line.trim());
      if (h) {
        cur = { heading: norm(h[1]), text: "" };
        out.push(cur);
      } else {
        if (!cur) {
          cur = { heading: "", text: "" };
          out.push(cur);
        }
        cur.text += ` ${norm(line)}`;
      }
    }
  }
  return out.filter((t) => t.heading || t.text.trim());
}

const has = (hay: string, needle: string) => ` ${hay} `.includes(` ${needle} `);

export function topicLinks(source: string, concepts: { id: string; title: string; term?: string | null }[], max = 400): [string, string][] {
  const topics = topicsOf(source);
  const members = topics.map(() => [] as { id: string; inHeading: boolean; at: number }[]);
  for (const c of concepts) {
    const ns = needles(c);
    for (let k = 0; k < topics.length; k++) {
      const t = topics[k];
      const inHeading = ns.some((n) => has(t.heading, n));
      const at = inHeading ? -1 : Math.min(...ns.map((n) => ` ${t.text} `.indexOf(` ${n} `)).filter((i) => i >= 0), Infinity);
      if (inHeading || at !== Infinity) members[k].push({ id: c.id, inHeading, at });
    }
  }
  const seen = new Set<string>();
  const out: [string, string][] = [];
  for (const m of members) {
    if (m.length < 2) continue;
    m.sort((a, b) => a.at - b.at);
    const hub = m.find((x) => x.inHeading) ?? m[0];
    for (const x of m) {
      if (x.id === hub.id) continue;
      const key = [hub.id, x.id].sort().join("|");
      if (seen.has(key)) continue;
      seen.add(key);
      out.push([hub.id, x.id]);
      if (out.length >= max) return out;
    }
  }
  return out;
}

