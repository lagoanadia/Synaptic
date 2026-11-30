// The Quiz section's pop colours: one per subject (by its place in the
// list), and the blocks inside a subject cycle through the rest.
export const POP = ["#ff6b57", "#1baf7a", "#ff4fa3", "#3b82f6", "#f5a524", "#14b8a6", "#ff8a3d"];
export const BLOCKS = ["#ffd23f", "#3b82f6", "#1baf7a", "#ff4fa3", "#8b5cf6", "#ff8a3d", "#14b8a6", "#ff6b57"];
export const HOME_BG = "#6c4cf5";

export const subjectColor = (index: number) => POP[index % POP.length];

const rgb = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const far = (a: string, b: string) => {
  const [x, y] = [rgb(a), rgb(b)];
  return Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]) > 90;
};

// Block colours that stand out on the subject's background.
export function blockColors(bg: string): string[] {
  const out = BLOCKS.filter((c) => far(c, bg));
  return out.length ? out : BLOCKS;
}

// Dark text on the light ones (yellow), white on the rest.
export const inkOn = (c: string) => {
  const [r, g, b] = rgb(c);
  return r * 0.299 + g * 0.587 + b * 0.114 > 175 ? "#18181b" : "#fff";
};

// A unit's short name for its block: "UD3 - Spring Boot" → "UD3",
// "Tema 4" → "T4", "Repaso" → "Repaso".
export function unitShort(name: string): { code: string; rest: string } {
  const n = name.trim();
  const m = /^([A-Za-zÁÉÍÓÚáéíóú]{1,4}\.?\s?\d+)\s*[-–:·.]?\s*(.*)$/.exec(n);
  if (m) {
    const code = /^(tema|unidad)/i.test(m[1]) ? `${m[1][0].toUpperCase()}${/\d+/.exec(m[1])![0]}` : m[1].replace(/[\s.]/g, "").toUpperCase();
    return { code, rest: m[2] };
  }
  if (/^(tema|unidad)\s+\d+/i.test(n)) return { code: `${n[0].toUpperCase()}${/\d+/.exec(n)![0]}`, rest: n.replace(/^\S+\s+\d+\s*[-–:·.]?\s*/, "") };
  return n.length <= 8 ? { code: n, rest: "" } : { code: n.split(/\s+/).map((w) => w[0]).join("").slice(0, 3).toUpperCase(), rest: n };
}

// A subject's code for its card: "AD" stays, "Acceso a Datos" → "AD".
export function subjectCode(title: string): string {
  const t = title.trim();
  if (t.length <= 5) return t.toUpperCase();
  const caps = t.match(/\b[A-ZÁÉÍÓÚ]{2,6}\b/);
  if (caps) return caps[0];
  return t.split(/\s+/).filter((w) => w.length > 2).map((w) => w[0]).join("").slice(0, 4).toUpperCase() || t.slice(0, 3).toUpperCase();
}
