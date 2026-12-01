import "server-only";
import { topicLinks } from "@/lib/topicLinks";
import { prisma } from "@/lib/prisma";
import { folderColor, folderCover, sheetsFor, type FolderCover } from "@/lib/covers";
import { dotState, type MapCluster } from "@/lib/knowledgeMap";
import { autoTitle, shortMapTitle } from "@/lib/text";
import type { TermHint } from "@/lib/terms";

// Data behind the page blocks (home, notebooks, folders). Every query is
// scoped to the signed-in user's own notebook/pursuits by the caller.

export type FolderItem = { id: string; title: string; cover: FolderCover; sheets: number; href: string; group?: string | null };

// The subjects in a notebook as folders. "Sheets" = what's left: due
// flashcards + concepts still to learn (study notebooks), or open tasks.
export async function folderItems(userId: string, sectionId: string, study: boolean): Promise<FolderItem[]> {
  const now = new Date();
  const pursuits = await prisma.pursuit.findMany({
    where: { ownerId: userId, sectionId, loose: false },
    orderBy: { lastTouchedAt: "desc" },
    select: {
      id: true,
      title: true,
      cover: true,
      _count: { select: { flashcards: { where: { dueDate: { lte: now } } } } },
      conceptMaps: { select: { concepts: { select: { status: true, statusAt: true } } } },
      projects: { select: { cards: { where: { status: { not: "DONE" } }, select: { id: true } } } },
    },
  });
  return pursuits.map((p) => {
    const conceptsLeft = p.conceptMaps.flatMap((m) => m.concepts).filter((c) => dotState(c) !== "known").length;
    const tasks = p.projects.reduce((n, pr) => n + pr.cards.length, 0);
    const pending = study ? p._count.flashcards + conceptsLeft : tasks;
    return { id: p.id, title: p.title, cover: folderCover(p.id, p.cover), sheets: sheetsFor(pending), href: `/pursuits/${p.id}` };
  });
}

const conceptSelect = { id: true, title: true, status: true, statusAt: true, depth: true, parentId: true } as const;

// One cluster per subject in a notebook.
export async function notebookMap(userId: string, sectionId: string): Promise<MapCluster[]> {
  const pursuits = await prisma.pursuit.findMany({
    where: { ownerId: userId, sectionId, loose: false },
    orderBy: { lastTouchedAt: "desc" },
    select: { id: true, title: true, cover: true, conceptMaps: { orderBy: { createdAt: "asc" }, select: mapSelect } },
  });
  // One cluster per subject, with every map of it.
  return pursuits
    .map((p) => ({
      id: p.id,
      label: p.title,
      color: folderColor(p.id, p.cover),
      nodes: p.conceptMaps.flatMap((m) => m.concepts.map((c) => ({ ...c, href: `/pursuits/${p.id}/learn/${m.id}?c=${c.id}` }))),
    }))
    .filter((c) => c.nodes.length > 0);
}

// One cluster per unit (group) in a subject; maps without a unit form
// their own cluster.
export async function folderMap(pursuitId: string, color: string): Promise<MapCluster[]> {
  const maps = await prisma.conceptMap.findMany({ where: { pursuitId }, orderBy: { createdAt: "asc" }, select: mapSelect });
  return clustersOf(pursuitId, color, maps);
}

const mapSelect = { id: true, title: true, sourceText: true, unit: { select: { id: true, name: true, order: true, completedAt: true } }, concepts: { select: { ...conceptSelect, term: true, linksOut: { select: { toId: true } } } } } as const;
type MapRow = { id: string; title: string; sourceText: string; unit: { id: string; name: string; order: number; completedAt?: Date | null } | null; concepts: (Omit<MapCluster["nodes"][number], "href" | "links"> & { term: string | null; linksOut: { toId: string }[] })[] };

function clustersOf(pursuitId: string, color: string, maps: MapRow[]): MapCluster[] {
  const clusters = new Map<string, MapCluster & { order: number }>();
  for (const m of maps) {
    const key = m.unit?.id ?? `map-${m.id}`;
    const name = shortMapTitle(m.unit?.name ?? m.title, 28);
    const c = clusters.get(key) ?? { id: key, label: name, color, nodes: [], order: m.unit?.order ?? 999 };
    // Links: the saved ones, plus concepts from the same topic of the notes.
    const extra = new Map<string, string[]>();
    const add = (a: string, b: string) => extra.set(a, [...(extra.get(a) ?? []), b]);
    for (const n of m.concepts) for (const l of n.linksOut) add(n.id, l.toId);
    for (const [a, b] of topicLinks(m.sourceText ?? "", m.concepts)) add(a, b);
    c.nodes.push(
      ...m.concepts.map((n) => ({ id: n.id, title: n.title, status: n.status, statusAt: n.statusAt, depth: n.depth, parentId: n.parentId, links: extra.get(n.id) ?? [], href: `/pursuits/${pursuitId}/learn/${m.id}?c=${n.id}` })),
    );
    clusters.set(key, c);
  }
  return [...clusters.values()].sort((a, b) => a.order - b.order).filter((c) => c.nodes.length > 0);
}

export type RecentPage = { id: string; title: string; href: string; where: string; at: Date };

// Latest pages across a notebook.
export async function recentPages(userId: string, sectionId: string, take = 6): Promise<RecentPage[]> {
  const dumps = await prisma.brainDump.findMany({
    where: { pursuit: { ownerId: userId, sectionId } },
    orderBy: { updatedAt: "desc" },
    take,
    select: { id: true, content: true, updatedAt: true, pursuit: { select: { id: true, title: true } }, notes: { select: { content: true }, take: 1 } },
  });
  return dumps.map((d) => ({
    id: d.id,
    title: autoTitle(d.notes[0]?.content ?? d.content, 8) || "Sin título",
    href: `/pursuits/${d.pursuit.id}/dump/${d.id}`,
    where: d.pursuit.title,
    at: d.updatedAt,
  }));
}

// Terms a page can mark: concepts on this subject's maps that have one,
// the page's own unit first.
export async function pageTerms(pursuitId: string, unitId: string | null): Promise<TermHint[]> {
  const rows = await prisma.concept.findMany({
    where: { term: { not: null }, map: { pursuitId } },
    orderBy: { order: "asc" },
    take: 120,
    select: { id: true, term: true, title: true, summary: true, mapId: true, map: { select: { unitId: true, title: true, unit: { select: { name: true } } } } },
  });
  const seen = new Set<string>();
  return rows
    .sort((a, b) => Number(b.map.unitId === unitId) - Number(a.map.unitId === unitId))
    .filter((r) => {
      const k = r.term!.toLowerCase();
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    })
    .map((r) => ({
      term: r.term!,
      title: r.title,
      summary: r.summary,
      href: `/pursuits/${pursuitId}/learn/${r.mapId}?c=${r.id}`,
      where: shortMapTitle(r.map.unit?.name ?? r.map.title, 28),
    }));
}

// A subject's units as a path (UD1 → UD2 → …): how much of each is learned
// (known = 1, fading = ½) and where to learn it. Units in their order;
// maps without a unit go last.
// unit: a real unit (UD1, UD2…); Entregas, General and the like are stops
// on the path but don't count as units.
// marked: ticked as complete by hand (shows 100%); canMark: it's a real
// unit row, so it can be ticked ("General" isn't one).
export type PathUnit = { id: string; label: string; name: string; pct: number; href: string; unit: boolean; marked: boolean; canMark: boolean };
export type SubjectPath = { id: string; title: string; color: string; units: PathUnit[] };

// "UD2", "U2", "Unidad 2", "Tema 2" → "UD2"; anything else (Entregas, a
// map's own title…) is not a unit and goes under "General".
export const unitLabel = (name: string): string | null => {
  const m = /^(?:ud|unidad|tema|t|u)\s*\.?\s*(\d+)/i.exec(name.trim());
  return m ? `UD${Number(m[1])}` : null;
};

export const notebookPaths = (userId: string, sectionId: string) => pathsOf({ ownerId: userId, sectionId, loose: false });
// One folder's own path (its page's map).
export const folderPath = async (pursuitId: string): Promise<SubjectPath | null> => (await pathsOf({ id: pursuitId }))[0] ?? null;

async function pathsOf(where: { id?: string; ownerId?: string; sectionId?: string; loose?: boolean }): Promise<SubjectPath[]> {
  const pursuits = await prisma.pursuit.findMany({
    where,
    orderBy: { lastTouchedAt: "desc" },
    select: { id: true, title: true, cover: true, conceptMaps: { orderBy: { createdAt: "asc" }, select: mapSelect } },
  });
  const now = Date.now();
  return pursuits
    .map((p) => {
      const units = new Map<string, PathUnit & { order: number; known: number; total: number }>();      // One stop per unit of the folder (in its order; "Unidad 2" shows as
      // "UD2"), and maps without a unit together under "General" at the end.
      for (const m of p.conceptMaps) {
        const key = m.unit?.id ?? "general";
        const name = m.unit?.name ?? "General";
        const label = m.unit ? (unitLabel(m.unit.name) ?? m.unit.name) : "General";
        const u = units.get(key) ?? { id: key, label, name, pct: 0, href: `/pursuits/${p.id}/learn/${m.id}`, order: m.unit?.order ?? 1e6, known: 0, total: 0, unit: !!m.unit && unitLabel(m.unit.name) !== null, marked: !!m.unit?.completedAt, canMark: !!m.unit };
        for (const c of m.concepts) {
          const s = dotState(c, now);
          u.known += s === "known" ? 1 : s === "fading" ? 0.5 : 0;
          u.total += 1;
        }
        units.set(key, u);
      }
      const list = [...units.values()]
        .filter((u) => u.total > 0)
        // Real units first, in their order; Entregas, General… after them.
        .sort((a, b) => Number(!unitLabel(a.name)) - Number(!unitLabel(b.name)) || a.order - b.order)
        // Ticked by hand: counts as fully learned, whatever its concepts say.
        .map(({ id, label, name, href, known, total, marked, canMark }) => ({ id, label, name, href, pct: marked ? 1 : Math.round((known / total) * 100) / 100, unit: unitLabel(name) !== null, marked, canMark }));
      return { id: p.id, title: p.title, color: folderColor(p.id, p.cover), units: list };
    })
    .filter((s) => s.units.length > 0);
}

// A notebook's loose pages (made without a folder), newest first, with the
// section tab they were made on.
export type LoosePage = RecentPage & { group: string | null };
export async function loosePages(userId: string, sectionId: string): Promise<LoosePage[]> {
  const dumps = await prisma.brainDump.findMany({
    where: { pursuit: { ownerId: userId, sectionId, loose: true } },
    orderBy: { updatedAt: "desc" },
    take: 50,
    select: { id: true, content: true, updatedAt: true, pursuitId: true, pursuit: { select: { group: true } }, notes: { select: { content: true }, take: 1 } },
  });
  return dumps.map((d) => ({ id: d.id, title: autoTitle(d.notes[0]?.content ?? d.content, 8) || "Sin título", href: `/pursuits/${d.pursuitId}/dump/${d.id}`, where: "", at: d.updatedAt, group: d.pursuit.group }));
}
