/** Line diff (Myers O(ND)) without dependencies, plus helpers for unified and side-by-side rendering. */
export type DiffOp = 'same' | 'add' | 'del';
/** a/b: 1-based line numbers in the old/new text. */
export type DiffLine = { op: DiffOp; text: string; a?: number; b?: number };

export function splitLines(s: string | null | undefined): string[] {
  if (!s) return [];
  const lines = s.replace(/\r\n?/g, '\n').split('\n');
  if (lines.length && lines[lines.length - 1] === '') lines.pop();
  return lines;
}

/** Above this edit distance we stop searching and report a full replacement (keeps the UI responsive). */
export const MAX_DIFF_EDITS = 2000;

type Op = { op: DiffOp; text: string };

export function diffLines(before: string | null | undefined, after: string | null | undefined): DiffLine[] {
  const a = splitLines(before);
  const b = splitLines(after);
  let pre = 0;
  while (pre < a.length && pre < b.length && a[pre] === b[pre]) pre++;
  let suf = 0;
  while (suf < a.length - pre && suf < b.length - pre && a[a.length - 1 - suf] === b[b.length - 1 - suf]) suf++;
  const am = a.slice(pre, a.length - suf);
  const bm = b.slice(pre, b.length - suf);
  const mid: Op[] = myers(am, bm) ?? [...am.map((text): Op => ({ op: 'del', text })), ...bm.map((text): Op => ({ op: 'add', text }))];
  const ops: Op[] = [
    ...a.slice(0, pre).map((text): Op => ({ op: 'same', text })),
    ...mid,
    ...a.slice(a.length - suf).map((text): Op => ({ op: 'same', text })),
  ];
  let ia = 0;
  let ib = 0;
  return ops.map((o) => {
    if (o.op === 'same') return { ...o, a: ++ia, b: ++ib };
    if (o.op === 'del') return { ...o, a: ++ia };
    return { ...o, b: ++ib };
  });
}

/** Myers shortest edit script. Returns undefined when the distance exceeds MAX_DIFF_EDITS. */
function myers(a: string[], b: string[]): Op[] | undefined {
  const n = a.length;
  const m = b.length;
  if (n === 0) return b.map((text) => ({ op: 'add', text }));
  if (m === 0) return a.map((text) => ({ op: 'del', text }));
  const max = Math.min(n + m, MAX_DIFF_EDITS);
  const off = max + 1;
  const v = new Int32Array(2 * max + 3);
  const trace: Int32Array[] = [];
  for (let d = 0; d <= max; d++) {
    trace.push(v.slice());
    for (let k = -d; k <= d; k += 2) {
      let x = k === -d || (k !== d && v[off + k - 1]! < v[off + k + 1]!) ? v[off + k + 1]! : v[off + k - 1]! + 1;
      let y = x - k;
      while (x < n && y < m && a[x] === b[y]) { x++; y++; }
      v[off + k] = x;
      if (x >= n && y >= m) return backtrack(trace, a, b, off);
    }
  }
  return undefined;
}

function backtrack(trace: Int32Array[], a: string[], b: string[], off: number): Op[] {
  const out: Op[] = [];
  let x = a.length;
  let y = b.length;
  for (let d = trace.length - 1; d >= 0; d--) {
    const v = trace[d]!;
    const k = x - y;
    const prevK = k === -d || (k !== d && v[off + k - 1]! < v[off + k + 1]!) ? k + 1 : k - 1;
    const prevX = v[off + prevK]!;
    const prevY = prevX - prevK;
    while (x > prevX && y > prevY) { out.push({ op: 'same', text: a[--x]! }); y--; }
    if (d > 0) {
      if (x === prevX) out.push({ op: 'add', text: b[--y]! });
      else out.push({ op: 'del', text: a[--x]! });
    }
  }
  while (x > 0 && y > 0) { out.push({ op: 'same', text: a[--x]! }); y--; }
  return out.reverse();
}

export type DiffStats = { added: number; removed: number };
export function diffStats(lines: DiffLine[]): DiffStats {
  let added = 0;
  let removed = 0;
  for (const l of lines) { if (l.op === 'add') added++; else if (l.op === 'del') removed++; }
  return { added, removed };
}

export type DiffChunk = { kind: 'lines'; lines: DiffLine[] } | { kind: 'gap'; count: number };

/** Collapses unchanged runs that are farther than `context` lines from any change into gap markers. */
export function diffHunks(lines: DiffLine[], context = 3): DiffChunk[] {
  const keep = lines.map(() => false);
  lines.forEach((l, i) => {
    if (l.op === 'same') return;
    for (let j = Math.max(0, i - context); j <= Math.min(lines.length - 1, i + context); j++) keep[j] = true;
  });
  const out: DiffChunk[] = [];
  let i = 0;
  while (i < lines.length) {
    if (keep[i]) {
      const chunk: DiffLine[] = [];
      while (i < lines.length && keep[i]) chunk.push(lines[i++]!);
      out.push({ kind: 'lines', lines: chunk });
    } else {
      let count = 0;
      while (i < lines.length && !keep[i]) { count++; i++; }
      out.push({ kind: 'gap', count });
    }
  }
  return out;
}

export type SplitRow = { left?: DiffLine; right?: DiffLine };

/** Pairs deletions with the additions that follow them, for a side-by-side view. */
export function toSplitRows(lines: DiffLine[]): SplitRow[] {
  const rows: SplitRow[] = [];
  let i = 0;
  while (i < lines.length) {
    const l = lines[i]!;
    if (l.op === 'same') { rows.push({ left: l, right: l }); i++; continue; }
    const dels: DiffLine[] = [];
    const adds: DiffLine[] = [];
    while (i < lines.length && lines[i]!.op === 'del') dels.push(lines[i++]!);
    while (i < lines.length && lines[i]!.op === 'add') adds.push(lines[i++]!);
    if (!dels.length && !adds.length) { rows.push({ left: l }); i++; continue; }
    for (let j = 0; j < Math.max(dels.length, adds.length); j++) rows.push({ left: dels[j], right: adds[j] });
  }
  return rows;
}
