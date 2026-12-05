import fs from 'node:fs';
import path from 'node:path';
import type { AgentEvent, Policy, PolicyAction } from '@agent-city/spec';

const SECRET_PATH_RE =
  String.raw`(^|[\s\\/"'=])(\.env(\.(?!example\b|sample\b|template\b)[\w.-]+)?|[\w.-]+\.(pem|key|p12|pfx)|id_(rsa|ed25519|ecdsa|dsa)|credentials(\.json)?)($|[\s"';|&>)])`;

const DANGEROUS_CMD_RE = [
  String.raw`\brm\s+(-[a-z]*r[a-z]*f|-[a-z]*f[a-z]*r|-r\s+-f|-f\s+-r|--recursive\s+--force|--force\s+--recursive)\b`,
  String.raw`\bgit\s+push\b.*(--force\b|--force-with-lease\b|\s-f\b)`,
  String.raw`\bgit\s+reset\s+--hard\b`,
  String.raw`\bgit\s+clean\s+-[a-z]*f`,
  String.raw`\bdrop\s+(table|database|schema)\b`,
  String.raw`\btruncate\s+table\b`,
  String.raw`\bmkfs(\.\w+)?\b`,
  String.raw`\bdd\s+if=`,
  String.raw`:\(\)\s*\{\s*:\|:&\s*\};:`,
  String.raw`\bchmod\s+-R\s+777\b`,
  String.raw`\bremove-item\b.*-recurse\b.*-force\b|\bremove-item\b.*-force\b.*-recurse\b`,
  String.raw`\b(rd|rmdir)\s+/s\b`,
  String.raw`\bformat\s+[a-z]:`,
].join('|');

/** Built-in policies: ask before writing/executing on secrets or running destructive commands; allow the rest. */
export function defaultPolicies(): Policy[] {
  return [
    {
      id: 'ask-secret-paths',
      description: 'Ask before writing or executing on secret files (.env, keys, credentials)',
      category: '^(write|execute|test)$',
      target: SECRET_PATH_RE,
      decision: 'ask',
      enabled: true,
    },
    {
      id: 'ask-dangerous-commands',
      description: 'Ask before destructive commands (rm -rf, git push --force, drop table...)',
      category: '^(write|execute|test)$',
      target: DANGEROUS_CMD_RE,
      decision: 'ask',
      enabled: true,
    },
    { id: 'default-allow', description: 'Allow everything else', decision: 'allow', enabled: true },
  ];
}

export type PolicyResult = { decision: PolicyAction; policyId?: string };

export type PolicyEngine = {
  evaluate(event: AgentEvent): PolicyResult;
  list(): Policy[];
  set(policies: Policy[]): void;
};

/** Max length of a user-supplied regex; longer patterns make the policy invalid (ReDoS guard). */
export const MAX_PATTERN_LENGTH = 500;
/** Values are truncated to this length before matching (ReDoS guard). */
export const MAX_MATCH_INPUT = 4096;

function compile(src: string | undefined): RegExp | null | undefined {
  if (src === undefined || src === '') return undefined;
  if (src.length > MAX_PATTERN_LENGTH) return null; // too long: never matches
  try {
    return new RegExp(src, 'i');
  } catch {
    return null; // invalid regex never matches
  }
}

function matches(re: RegExp | null | undefined, value: string | undefined): boolean {
  if (re === undefined) return true;
  if (re === null || value === undefined) return false;
  return re.test(value.length > MAX_MATCH_INPUT ? value.slice(0, MAX_MATCH_INPUT) : value);
}

/** First enabled policy whose action/category/target regexes all match wins; no match = allow. */
export function createPolicyEngine(initial: Policy[] = defaultPolicies()): PolicyEngine {
  let compiled: { p: Policy; action?: RegExp | null; category?: RegExp | null; target?: RegExp | null }[] = [];
  let policies: Policy[] = [];
  const set = (ps: Policy[]): void => {
    policies = ps.map((p) => ({ ...p }));
    compiled = policies.map((p) => ({ p, action: compile(p.action), category: compile(p.category), target: compile(p.target) }));
  };
  set(initial);
  return {
    evaluate(event) {
      const step = event.step;
      for (const c of compiled) {
        if (c.p.enabled === false) continue;
        if (!matches(c.action, step?.action)) continue;
        if (!matches(c.category, step?.category)) continue;
        if (!matches(c.target, step?.target ?? step?.summary)) continue;
        return { decision: c.p.decision, policyId: c.p.id };
      }
      return { decision: 'allow' };
    },
    list: () => policies.map((p) => ({ ...p })),
    set,
  };
}

const VALID: PolicyAction[] = ['allow', 'deny', 'ask'];

export function isPolicyArray(v: unknown): v is Policy[] {
  return (
    Array.isArray(v) &&
    v.every((p) => {
      if (!p || typeof p !== 'object') return false;
      const o = p as Record<string, unknown>;
      return typeof o.id === 'string' && VALID.includes(o.decision as PolicyAction) &&
        ['action', 'category', 'target', 'description'].every((k) => o[k] === undefined || typeof o[k] === 'string') &&
        ['action', 'category', 'target'].every((k) => o[k] === undefined || (o[k] as string).length <= MAX_PATTERN_LENGTH) &&
        (o.enabled === undefined || typeof o.enabled === 'boolean');
    })
  );
}

function readConfig(file: string): Record<string, unknown> {
  try {
    const v: unknown = JSON.parse(fs.readFileSync(file, 'utf8'));
    return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

export function loadPolicies(home: string): Policy[] {
  const cfg = readConfig(path.join(home, 'config.json'));
  return isPolicyArray(cfg.policies) ? cfg.policies : defaultPolicies();
}

export function savePolicies(home: string, policies: Policy[]): void {
  const file = path.join(home, 'config.json');
  const cfg = readConfig(file);
  cfg.policies = policies;
  fs.mkdirSync(home, { recursive: true });
  fs.writeFileSync(file, JSON.stringify(cfg, null, 2));
}
