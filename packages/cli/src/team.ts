import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { redactDeep, type Lesson } from '@agent-city/spec';

/**
 * Team memory without a cloud: verified lessons a person chooses to share are written to
 * `<repo>/.agentcity/team-lessons.jsonl` and travel with the project's own git history.
 * One lesson per line, sorted by id, so pull requests show exactly what is shared.
 */
export const TEAM_FILE = path.join('.agentcity', 'team-lessons.jsonl');
export const TEAM_TAG = 'team';
const MAX_TEXT = 2_000;
const MAX_EVIDENCE = 2_000;
const MAX_TAGS = 20;
const MAX_LESSONS = 5_000;

/** What is stored in the repository: no session or agent ids, no scores (those stay personal). */
export type TeamLesson = {
  id: string;
  text: string;
  project?: string;
  tags: string[];
  evidence: string;
  tool: string;
  createdAt: string;
};

/** The repository root containing `start` (nearest folder with .git), or `start` itself. */
export function findRepoRoot(start: string = process.cwd()): string {
  let dir = path.resolve(start);
  for (;;) {
    if (fs.existsSync(path.join(dir, '.git'))) return dir;
    const up = path.dirname(dir);
    if (up === dir) return path.resolve(start);
    dir = up;
  }
}

export function toTeamLesson(l: Lesson): TeamLesson {
  if (!l.verified || !l.evidence.trim()) throw new Error('only verified lessons with evidence can be shared');
  return redactDeep({
    id: l.id,
    text: l.text,
    ...(l.project ? { project: l.project } : {}),
    tags: l.tags.filter((t) => t !== TEAM_TAG),
    evidence: l.evidence,
    tool: l.source.tool,
    createdAt: l.createdAt,
  });
}

const isStr = (v: unknown, max: number): v is string => typeof v === 'string' && v.trim().length > 0 && v.length <= max;

/** Validates one untrusted line from the repository. Returns null when it is not a well-formed lesson. */
export function parseTeamLesson(line: string): TeamLesson | null {
  let v: unknown;
  try { v = JSON.parse(line); } catch { return null; }
  if (!v || typeof v !== 'object') return null;
  const o = v as Record<string, unknown>;
  if (!isStr(o.id, 128) || !isStr(o.text, MAX_TEXT) || !isStr(o.evidence, MAX_EVIDENCE) || !isStr(o.tool, 64)) return null;
  if (typeof o.createdAt !== 'string' || Number.isNaN(Date.parse(o.createdAt))) return null;
  if (!Array.isArray(o.tags) || o.tags.length > MAX_TAGS || !o.tags.every((t) => isStr(t, 64))) return null;
  if (o.project !== undefined && !isStr(o.project, 200)) return null;
  return redactDeep({
    id: o.id, text: o.text, ...(o.project ? { project: o.project as string } : {}), tags: o.tags as string[],
    evidence: o.evidence, tool: o.tool, createdAt: o.createdAt,
  });
}

export function readTeamFile(root: string): { lessons: TeamLesson[]; invalid: number } {
  const file = path.join(root, TEAM_FILE);
  if (!fs.existsSync(file)) return { lessons: [], invalid: 0 };
  const lessons: TeamLesson[] = [];
  let invalid = 0;
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    if (!line.trim()) continue;
    const l = parseTeamLesson(line);
    if (l && lessons.length < MAX_LESSONS) lessons.push(l); else invalid++;
  }
  return { lessons, invalid };
}

/** Writes the file sorted by id, one JSON object per line (stable diffs, few merge conflicts). */
export function writeTeamFile(root: string, lessons: TeamLesson[]): string {
  const file = path.join(root, TEAM_FILE);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const byId = new Map(lessons.map((l) => [l.id, l]));
  const body = [...byId.values()].sort((a, b) => a.id.localeCompare(b.id)).map((l) => JSON.stringify(l)).join('\n');
  fs.writeFileSync(file, body ? body + '\n' : '');
  return file;
}

/** Same lesson already known locally: same text and evidence (ids differ once imported). */
const key = (text: string, evidence: string): string => `${text.trim()}\u0000${evidence.trim()}`;

/** Team lessons that are not yet in the local memory. */
export function missingLocally(team: TeamLesson[], local: Lesson[]): TeamLesson[] {
  const known = new Set(local.map((l) => key(l.text, l.evidence)));
  return team.filter((t) => !known.has(key(t.text, t.evidence)));
}
