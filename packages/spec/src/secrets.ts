const REDACTED = '[REDACTED]';

const TOKEN_PATTERNS: RegExp[] = [
  /sk-ant-[A-Za-z0-9_-]{10,}/g, // Anthropic
  /sk-(?:proj-)?[A-Za-z0-9_-]{20,}/g, // OpenAI
  /gh[pousr]_[A-Za-z0-9]{20,}/g, // GitHub
  /github_pat_[A-Za-z0-9_]{20,}/g,
  /AKIA[0-9A-Z]{16}/g, // AWS access key id
  /AIza[0-9A-Za-z_-]{35}/g, // Google API key
  /xox[abprs]-[A-Za-z0-9-]{10,}/g, // Slack
  /eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/g, // JWT
  /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g,
];

const AUTH_HEADER = /\b(Bearer|Basic|Token)\s+[A-Za-z0-9._~+/=-]{8,}/gi;
const URL_CREDS = /\b((?:https?|postgres(?:ql)?|mysql|mongodb(?:\+srv)?|redis|amqp):\/\/[^:/\s@]+:)[^@\s]+@/gi;
const ASSIGNMENT =
  /\b([A-Za-z0-9_.-]*(?:SECRET|TOKEN|PASSWORD|PASSWD|PWD|API[_-]?KEY|PRIVATE[_-]?KEY|ACCESS[_-]?KEY|CREDENTIALS?)[A-Za-z0-9_]*)(["']?\s*[:=]\s*["']?)([^\s"'&;,]+)/gi;
const CLI_FLAG = /(--(?:password|token|api-key|secret)[=\s]+)(\S+)/gi;

/** Removes tokens, keys and credentials from a string. */
export function redactSecrets(text: string): string {
  let out = text;
  for (const p of TOKEN_PATTERNS) out = out.replace(p, REDACTED);
  out = out.replace(AUTH_HEADER, (_m, scheme: string) => `${scheme} ${REDACTED}`);
  out = out.replace(URL_CREDS, (_m, prefix: string) => `${prefix}${REDACTED}@`);
  out = out.replace(ASSIGNMENT, (m, k: string, sep: string, v: string) => (v === REDACTED ? m : `${k}${sep}${REDACTED}`));
  out = out.replace(CLI_FLAG, (_m, flag: string) => `${flag}${REDACTED}`);
  return out;
}

/** True for paths whose content must never be shown or stored (.env, key files). */
export function isSecretPath(p: string): boolean {
  const base = p.split(/[\\/]/).pop() ?? '';
  if (/^\.env(\..*)?$/i.test(base)) return !/\.(example|sample|template)$/i.test(base);
  return /\.(pem|key|p12|pfx)$/i.test(base) || /^id_(rsa|ed25519|ecdsa|dsa)$/.test(base) || /^credentials(\.json)?$/i.test(base);
}

/** Deeply redacts every string inside a value (returns a copy). */
export function redactDeep<T>(value: T): T {
  if (typeof value === 'string') return redactSecrets(value) as T;
  if (Array.isArray(value)) return value.map((v) => redactDeep(v)) as T;
  if (value && typeof value === 'object') {
    const o: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) o[k] = redactDeep(v);
    return o as T;
  }
  return value;
}
