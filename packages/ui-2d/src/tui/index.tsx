import { mkdir, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { render } from 'ink';
import { connectEngine, createAgentCityStore, detectLang, runDemo, setCurrentClient, type Lang } from '@agent-city/ui-core';
import { TuiApp, type TuiTab } from './app.js';

export { TuiApp, TABS, type TuiProps, type TuiTab } from './app.js';

export type RunTuiOptions = { url?: string; demo?: boolean; lang?: Lang; tab?: TuiTab };

/** Where `m` writes session cards: ~/.agentcity/cards (AGENTCITY_HOME respected). */
export function cardsDir(): string {
  return path.join(process.env.AGENTCITY_HOME ?? path.join(os.homedir(), '.agentcity'), 'cards');
}

export async function saveCardMarkdown(sessionId: string, md: string, dir = cardsDir()): Promise<string> {
  await mkdir(dir, { recursive: true });
  const file = path.join(dir, `${sessionId.replace(/[^\w.-]+/g, '_')}.md`);
  await writeFile(file, md, 'utf8');
  return file;
}

export type CliArgs = RunTuiOptions;
/** Parses `agentcity-tui [url] [--demo] [--lang es|en] [--en]`. */
export function parseTuiArgs(argv: string[]): CliArgs {
  const out: CliArgs = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]!;
    if (a === '--demo') out.demo = true;
    else if (a === '--en' || a === '--es') out.lang = a.slice(2) as Lang;
    else if (a === '--lang' || a.startsWith('--lang=')) {
      const v = a.includes('=') ? a.split('=')[1] : argv[++i];
      if (v === 'es' || v === 'en') out.lang = v;
    } else if (!a.startsWith('--')) out.url = a;
  }
  return out;
}

/** Starts the terminal UI. Resolves when the user quits. Without a TTY it renders read-only. */
export async function runTui(opts: RunTuiOptions | string = {}): Promise<void> {
  const o = typeof opts === 'string' ? { url: opts } : opts;
  const store = createAgentCityStore({ lang: o.lang ?? detectLang(process.env.LANG) });
  const client = o.demo ? runDemo({ store, loop: true }) : connectEngine(o.url, { store });
  setCurrentClient(client);
  const tty = Boolean(process.stdin.isTTY);
  const app = render(<TuiApp store={store} client={client} initialTab={o.tab} readOnly={!tty} saveMarkdown={saveCardMarkdown} />, { exitOnCtrlC: true });
  await app.waitUntilExit();
  client.close();
}
