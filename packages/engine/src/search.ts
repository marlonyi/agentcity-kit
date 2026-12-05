import type { Lesson } from '@agent-city/spec';

/**
 * Lesson search by words, not by exact phrase: "arreglar el redondeo de precios" finds a lesson that mentions
 * "redondear" and "precio". Local and dependency-free; lesson counts per machine are small.
 */

const STOP = new Set(
  ('a al algo como con de del el en es esa ese esta este hay la las lo los mas me mi muy no o para pero por que se sin ' +
    'su sus un una uno y ya the a an and are as at be by for from how in into is it of on or that the this to was with ' +
    'what when where which why will your you fix arreglar hacer usar use make').split(' '),
);

/** Lowercase, no accents, words of 3+ letters without stop words, cut to a 5-letter root (cheap stemming es/en). */
export function terms(text: string): string[] {
  const words = text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length >= 3 && !STOP.has(w));
  return [...new Set(words.map((w) => (w.length > 5 ? w.slice(0, 5) : w)))];
}

/**
 * Orders lessons by relevance to `q`: share of query terms found (tags weigh double), then score and uses.
 * Without a query: by score and uses. Lessons matching no term are left out.
 */
export function rankLessons(lessons: readonly Lesson[], q?: string): Lesson[] {
  const byScore = (a: Lesson, b: Lesson) => b.score - a.score || b.uses - a.uses;
  const want = q ? terms(q) : [];
  if (want.length === 0) {
    if (q && q.trim()) {
      const needle = q.trim().toLowerCase();
      return lessons.filter((l) => l.text.toLowerCase().includes(needle) || l.tags.some((t) => t.toLowerCase().includes(needle))).sort(byScore);
    }
    return [...lessons].sort(byScore);
  }
  const scored: { l: Lesson; r: number }[] = [];
  for (const l of lessons) {
    const body = terms(`${l.text} ${l.project ?? ''}`);
    const tags = terms(l.tags.join(' '));
    // prefix either way: "test" finds "tests"/"testi(ng)", "vite" finds "vitest", "pnp" finds "pnpm"
    const has = (list: string[], t: string) => list.some((w) => w.startsWith(t) || t.startsWith(w));
    let hit = 0;
    for (const t of want) hit += has(tags, t) ? 2 : has(body, t) ? 1 : 0;
    if (hit > 0) scored.push({ l, r: hit / want.length });
  }
  return scored.sort((a, b) => b.r - a.r || byScore(a.l, b.l)).map((x) => x.l);
}
