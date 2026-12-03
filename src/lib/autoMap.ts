import "server-only";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { aiBudget } from "@/lib/access";
import { termFromTitle } from "@/lib/terms";
import { MAX_SOURCE_CHARS, breakDown, explainTerm, newConcepts, pruneConcepts } from "@/lib/internalizeAi";

// Below this much new text, a save doesn't touch the map (no AI call for
// fixing a typo).
const MIN_NEW_CHARS = 300;
// A unit's map stops growing by itself past this many concepts.
const MAX_AUTO_CONCEPTS = 20;

// The unit's material: organized notes, plus pages not organized yet.
async function unitSource(pursuitId: string, unitId: string | null): Promise<string> {
  const [notes, dumps] = await Promise.all([
    prisma.note.findMany({ where: { pursuitId, sectionId: unitId }, orderBy: { createdAt: "asc" }, select: { content: true } }),
    prisma.brainDump.findMany({ where: { pursuitId, sectionId: unitId, notes: { none: {} } }, orderBy: { createdAt: "asc" }, select: { content: true } }),
  ]);
  return [...notes.map((n) => n.content), ...dumps.map((d) => d.content ?? "")]
    .filter((t) => t.trim())
    .join("\n\n---\n\n")
    .slice(0, MAX_SOURCE_CHARS);
}

// The concept map of one unit, kept in step with its notes: created the
// first time there's enough material, then extended with whatever new
// concepts later notes bring. One map per unit; pages without a unit share
// a general one. Only in notebooks with study tools. Runs after a save
// (in the background), so failures are silent and retried next save.
export async function refreshUnitMap(userId: string, pursuitId: string, unitId: string | null): Promise<void> {
  const pursuit = await prisma.pursuit.findFirst({
    where: { id: pursuitId, OR: [{ ownerId: userId }, { members: { some: { userId } } }] },
    select: { id: true, study: true, section: { select: { study: true } }, owner: { select: { email: true } } },
  });
  if (!pursuit || (pursuit.study ?? pursuit.section?.study) === false) return;

  const [source, unit] = await Promise.all([
    unitSource(pursuitId, unitId),
    unitId ? prisma.pursuitContentSection.findFirst({ where: { id: unitId, pursuitId }, select: { name: true, offMap: true } }) : null,
  ]);
  // Taken off the map by hand: stays off until it's added back.
  if (unit?.offMap) return;
  if (source.length < MIN_NEW_CHARS) return;

  const existing = await prisma.conceptMap.findFirst({
    where: { pursuitId, unitId, sourceKind: "auto" },
    select: { id: true, sourceText: true, language: true, concepts: { select: { id: true, title: true } } },
  });
  if (existing && source.length - existing.sourceText.length < MIN_NEW_CHARS) return;

  const budget = await aiBudget(userId, pursuit.owner.email);
  if (await budget.check()) return;

  if (!existing) {
    const breakdown = await breakDown(source, "Español", "The source is a student's own notes on one unit of a subject.");
    if (!breakdown) return;
    // Another save may have created it meanwhile.
    if (await prisma.conceptMap.findFirst({ where: { pursuitId, unitId, sourceKind: "auto" }, select: { id: true } })) return;
    await budget.charge();
    const map = await prisma.conceptMap.create({
      data: { pursuitId, unitId, title: unit?.name ?? "General", sourceKind: "auto", sourceRef: "Tus apuntes", sourceText: source, language: "Español" },
    });
    const ids = new Map<string, string>();
    for (const [order, c] of breakdown.concepts.entries()) {
      const row = await prisma.concept.create({
        data: { mapId: map.id, order, title: c.title, term: c.term, summary: c.summary, explanation: c.explanation, excerpt: c.excerpt, excerptFrom: c.excerptFrom },
      });
      ids.set(c.key, row.id);
    }
    if (breakdown.links.length) {
      await prisma.conceptLink.createMany({
        data: breakdown.links.map((l) => ({ fromId: ids.get(l.from)!, toId: ids.get(l.to)!, label: l.label })),
        skipDuplicates: true,
      });
    }
  } else {
    // A full map only grows by hand (the + on the map).
    if (existing.concepts.length >= MAX_AUTO_CONCEPTS) return;
    const added = await newConcepts(source, existing.concepts.map((c) => c.title), existing.language || "Español");
    if (!added) return;
    await budget.charge();
    const byTitle = new Map(existing.concepts.map((c) => [c.title, c.id]));
    const ids = new Map<string, string>();
    const start = existing.concepts.length;
    for (const [i, c] of added.concepts.entries()) {
      const row = await prisma.concept.create({
        data: { mapId: existing.id, order: start + i, title: c.title, term: c.term, summary: c.summary, explanation: c.explanation, excerpt: c.excerpt, excerptFrom: c.excerptFrom },
      });
      ids.set(c.key, row.id);
    }
    const links = added.links.filter((l) => ids.has(l.from) && byTitle.has(l.toTitle));
    if (links.length) {
      await prisma.conceptLink.createMany({
        data: links.map((l) => ({ fromId: byTitle.get(l.toTitle)!, toId: ids.get(l.from)!, label: l.label })),
        skipDuplicates: true,
      });
    }
    await prisma.conceptMap.update({ where: { id: existing.id }, data: { sourceText: source } });
  }
  revalidatePath(`/pursuits/${pursuitId}`);
}

// Notes written before maps made themselves: on opening a subject, its
// units that have notes but no map yet get one (a few per visit, in the
// background).
export async function backfillMaps(userId: string, pursuitId: string, perVisit = 3): Promise<void> {
  const [units, maps, loose] = await Promise.all([
    prisma.pursuitContentSection.findMany({
      where: { pursuitId, OR: [{ notes: { some: {} } }, { brainDumps: { some: {} } }] },
      orderBy: { order: "asc" },
      select: { id: true },
    }),
    prisma.conceptMap.findMany({ where: { pursuitId }, select: { unitId: true } }),
    prisma.brainDump.count({ where: { pursuitId, sectionId: null } }),
  ]);
  const mapped = new Set(maps.map((m) => m.unitId));
  const todo: (string | null)[] = units.map((u) => u.id).filter((id) => !mapped.has(id));
  if (loose > 0 && !mapped.has(null)) todo.push(null);
  for (const unitId of todo.slice(0, perVisit)) await refreshUnitMap(userId, pursuitId, unitId).catch(() => {});
}

// "Añadir al mapa" (from a selection in a note, or the map's +): a concept
// the student names, explained from the unit's notes. Goes into the given
// map, or the unit's own (made empty if there's none yet). An existing
// concept with that name is returned instead of a copy.
export async function addNamedConcept(
  userId: string,
  pursuitId: string,
  where: { mapId: string } | { unitId: string | null },
  text: string,
  // The text was selected in a page: it is the word as the notes write it, so
  // it's the concept's term (what gets the dotted underline) whatever the AI
  // says, and even if the page hasn't been saved with it yet.
  inPage = false,
): Promise<{ error: string } | { error: null; mapId: string; conceptId: string }> {
  const name = text.replace(/\s+/g, " ").trim().slice(0, 80);
  if (name.length < 2) return { error: "Selecciona una palabra o frase" };
  const pursuit = await prisma.pursuit.findFirst({
    where: { id: pursuitId, OR: [{ ownerId: userId }, { members: { some: { userId } } }] },
    select: { owner: { select: { email: true } } },
  });
  if (!pursuit) return { error: "No encontrado" };

  let map =
    "mapId" in where
      ? await prisma.conceptMap.findFirst({ where: { id: where.mapId, pursuitId }, select: { id: true, unitId: true, language: true } })
      : await prisma.conceptMap.findFirst({ where: { pursuitId, unitId: where.unitId, sourceKind: "auto" }, select: { id: true, unitId: true, language: true } });
  if (!map && "unitId" in where) {
    const unit = where.unitId ? await prisma.pursuitContentSection.findFirst({ where: { id: where.unitId, pursuitId }, select: { name: true } }) : null;
    // Adding a concept by hand puts a unit that was taken off the map back on it.
    if (where.unitId) await prisma.pursuitContentSection.updateMany({ where: { id: where.unitId, pursuitId, offMap: true }, data: { offMap: false } });
    map = await prisma.conceptMap.create({
      data: { pursuitId, unitId: where.unitId, title: unit?.name ?? "General", sourceKind: "auto", sourceRef: "Tus apuntes", sourceText: "", language: "Español" },
      select: { id: true, unitId: true, language: true },
    });
  }
  if (!map) return { error: "Mapa no encontrado" };

  const same = await prisma.concept.findFirst({
    where: { mapId: map.id, OR: [{ title: { equals: name, mode: "insensitive" } }, { term: { equals: name, mode: "insensitive" } }] },
    select: { id: true, term: true },
  });
  if (same) {
    // Added earlier without a term (so no underline in the page): now it has one.
    if (inPage && !same.term) await prisma.concept.update({ where: { id: same.id }, data: { term: name } });
    return { error: null, mapId: map.id, conceptId: same.id };
  }

  const budget = await aiBudget(userId, pursuit.owner.email);
  const limited = await budget.check();
  if (limited) return { error: limited };
  const c = await explainTerm(name, await unitSource(pursuitId, map.unitId), map.language || "Español");
  if (!c) return { error: "No se ha podido explicar. Prueba otra vez." };
  await budget.charge();
  const order = await prisma.concept.count({ where: { mapId: map.id, parentId: null } });
  const row = await prisma.concept.create({
    data: { mapId: map.id, order, title: c.title, term: inPage ? name : c.term, summary: c.summary, explanation: c.explanation, excerpt: c.excerpt, excerptFrom: c.excerptFrom },
  });
  revalidatePath(`/pursuits/${pursuitId}`);
  return { error: null, mapId: map.id, conceptId: row.id };
}

// Concepts saved before terms existed get theirs from the title, when the
// notes write it (no AI). Ones not found are left for next time, in case
// new notes mention them.
export async function fillMissingTerms(pursuitId: string): Promise<void> {
  const maps = await prisma.conceptMap.findMany({
    where: { pursuitId, concepts: { some: { term: null } } },
    select: { unitId: true, sourceText: true, concepts: { where: { term: null }, select: { id: true, title: true } } },
  });
  for (const m of maps) {
    const source = `${await unitSource(pursuitId, m.unitId)}\n\n${m.sourceText}`;
    for (const c of m.concepts) {
      const term = termFromTitle(c.title, source);
      if (term) await prisma.concept.update({ where: { id: c.id }, data: { term } });
    }
  }
}

// Every concept belongs to a unit when a folder has units: none is ever
// left without one. Run before a folder's (or notebook's) map is drawn.
// Each concept on a map without a unit goes to the unit whose notes it came
// from: the one whose notes share the most of its words (title, term,
// excerpt, summary). A map that mixes units is split between them; each
// unit's concepts land on that unit's own map (made if needed). Emptied
// maps are deleted. Pages still without a unit keep their own map.
export async function tidyUnitlessMaps(pursuitId: string): Promise<void> {
  const units = await prisma.pursuitContentSection.findMany({ where: { pursuitId }, orderBy: { order: "asc" }, select: { id: true, name: true } });
  if (units.length === 0) return;
  const maps = await prisma.conceptMap.findMany({
    where: { pursuitId, unitId: null },
    select: { id: true, sourceKind: true, concepts: { select: { id: true, title: true, term: true, excerpt: true, summary: true } } },
  });
  if (maps.length === 0) return;
  // The "General" map of pages without a unit stays while such pages exist.
  const looseLeft = (await unitSource(pursuitId, null)).trim().length > 0;
  const todo = maps.filter((m) => !(m.sourceKind === "auto" && looseLeft));
  if (todo.length === 0) return;

  const texts = await Promise.all(units.map((u) => unitSource(pursuitId, u.id)));
  const norm = (x: string) => x.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  const lower = texts.map(norm);
  const words = (x: string) => [...new Set(norm(x).match(/[a-z0-9_]{4,}/g) ?? [])];
  // Without notes to compare, the unit with the most material.
  const fallback = lower.reduce((best, t, i) => (t.length > lower[best].length ? i : best), 0);
  const unitFor = (c: { title: string; term: string | null; excerpt: string | null; summary: string }) => {
    const key = [c.term, c.title].filter(Boolean).map((x) => norm(x!));
    const ws = words([c.title, c.term ?? "", c.excerpt ?? "", c.summary].join(" "));
    let best = fallback;
    let top = 0;
    lower.forEach((t, i) => {
      // Its own name appearing in a unit's notes counts most.
      const score = key.reduce((n, k) => n + (k.length > 2 && t.includes(k) ? 10 : 0), 0) + ws.reduce((n, w) => n + (t.includes(w) ? 1 : 0), 0);
      if (score > top) {
        top = score;
        best = i;
      }
    });
    return units[best];
  };

  const targetMap = new Map<string, string>();
  async function mapOf(unitIndex: number): Promise<string> {
    const u = units[unitIndex];
    const known = targetMap.get(u.id);
    if (known) return known;
    const existing = await prisma.conceptMap.findFirst({ where: { pursuitId, unitId: u.id }, orderBy: [{ sourceKind: "asc" }, { createdAt: "asc" }], select: { id: true, sourceKind: true } });
    const auto = existing?.sourceKind === "auto" ? existing : await prisma.conceptMap.findFirst({ where: { pursuitId, unitId: u.id, sourceKind: "auto" }, select: { id: true, sourceKind: true } });
    const id = (auto ?? existing)?.id ?? (await prisma.conceptMap.create({ data: { pursuitId, unitId: u.id, title: u.name, sourceKind: "auto", sourceRef: "Tus apuntes", sourceText: texts[unitIndex], language: "Español" }, select: { id: true } })).id;
    targetMap.set(u.id, id);
    return id;
  }

  for (const m of todo) {
    for (const c of m.concepts) {
      const unit = unitFor(c);
      const mapId = await mapOf(units.indexOf(unit));
      await prisma.concept.update({ where: { id: c.id }, data: { mapId } });
    }
    await prisma.conceptMap.delete({ where: { id: m.id } });
  }
  // A concept whose parent ended up on another unit's map stands on its own.
  const moved = await prisma.concept.findMany({ where: { map: { pursuitId }, parentId: { not: null } }, select: { id: true, mapId: true, parent: { select: { mapId: true } } } });
  const orphans = moved.filter((c) => c.parent && c.parent.mapId !== c.mapId).map((c) => c.id);
  if (orphans.length) await prisma.concept.updateMany({ where: { id: { in: orphans } }, data: { parentId: null, depth: 0 } });
}

// Maps made before the concept criteria were strict get cleaned once: the
// AI keeps the real concepts, drops steps / list items / everyday words
// (only ones never studied, so no progress is lost) and adds the grouping
// concept those steps belonged to. A few maps per visit, in the background.
export async function pruneMaps(userId: string, pursuitIds: string[], perVisit = 3): Promise<void> {
  if (!pursuitIds.length) return;
  const maps = await prisma.conceptMap.findMany({
    where: { pursuitId: { in: pursuitIds }, sourceKind: "auto", prunedAt: null, pursuit: { OR: [{ ownerId: userId }, { members: { some: { userId } } }] } },
    orderBy: { createdAt: "asc" },
    take: perVisit,
    select: { id: true, pursuitId: true, unitId: true, language: true, sourceText: true },
  });
  for (const m of maps) await pruneMap(userId, m).catch(() => {});
}

async function pruneMap(userId: string, m: { id: string; pursuitId: string; unitId: string | null; language: string; sourceText: string }) {
  // Claim it, so two visits at once don't clean it twice.
  const claimed = await prisma.conceptMap.updateMany({ where: { id: m.id, prunedAt: null }, data: { prunedAt: new Date() } });
  if (!claimed.count) return;
  const concepts = await prisma.concept.findMany({ where: { mapId: m.id }, orderBy: { order: "asc" }, select: { id: true, title: true, summary: true, status: true, order: true } });
  // Small maps are fine as they are.
  if (concepts.length <= 6) return;
  const owner = await prisma.pursuit.findUnique({ where: { id: m.pursuitId }, select: { owner: { select: { email: true } } } });
  const budget = await aiBudget(userId, owner?.owner.email);
  const release = () => prisma.conceptMap.update({ where: { id: m.id }, data: { prunedAt: null } });
  if (await budget.check()) return void (await release());
  const fresh = await unitSource(m.pursuitId, m.unitId);
  const source = fresh.length >= 200 ? fresh : m.sourceText;
  const r = await pruneConcepts(concepts, source, m.language || "Español");
  // The AI didn't answer: try again on a later visit.
  if (!r) return void (await release());
  await budget.charge();
  const keep = new Set(r.keep);
  // An answer that would leave almost nothing is a misread: leave the map be.
  if (keep.size + r.add.length < 3) return;
  const drop = concepts.filter((c, i) => !keep.has(i) && c.status === "NEW").map((c) => c.id);
  const existing = new Set(concepts.map((c) => c.title.toLowerCase()));
  const add = r.add.filter((c) => !existing.has(c.title.toLowerCase()));
  let order = Math.max(0, ...concepts.map((c) => c.order)) + 1;
  await prisma.$transaction([
    // Children of a dropped concept move up instead of going with it.
    prisma.concept.updateMany({ where: { parentId: { in: drop }, id: { notIn: drop } }, data: { parentId: null, depth: 0 } }),
    prisma.concept.deleteMany({ where: { id: { in: drop } } }),
    ...add.map((c) =>
      prisma.concept.create({ data: { mapId: m.id, order: order++, title: c.title, term: c.term, summary: c.summary, explanation: c.explanation, excerpt: c.excerpt, excerptFrom: c.excerptFrom } }),
    ),
  ]);
  revalidatePath(`/pursuits/${m.pursuitId}`);
}
