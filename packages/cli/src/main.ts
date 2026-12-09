import { createContext, type Context } from './context.js';
import { decide, init, memory, policy, start, status, uninstall, type Flags } from './commands.js';
import { exportCmd, integrationsCmd, share } from './share.js';
import { auditCmd } from './audit.js';
import { teamCmd } from './teamcity.js';
import { slackCmd } from './slack.js';
import { specCmd } from './spec.js';
import { packCmd } from './packs.js';
import { serverCmd, syncCmd } from './sync.js';
import { modelsCmd } from './models.js';
import { budgetCmd } from './budget.js';
import { autostartCmd, stopCmd } from './autostart.js';

export function parseArgs(argv: string[]): { positional: string[]; flags: Flags } {
  const positional: string[] = [];
  const flags: Flags = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]!;
    if (!a.startsWith('--')) { positional.push(a); continue; }
    const eq = a.indexOf('=');
    const key = eq > 0 ? a.slice(2, eq) : a.slice(2);
    let val: string | boolean;
    if (eq > 0) val = a.slice(eq + 1);
    else if (argv[i + 1] !== undefined && !argv[i + 1]!.startsWith('--')) val = argv[++i]!;
    else val = true;
    const prev = flags[key];
    flags[key] = prev === undefined || typeof val === 'boolean' ? val : ([] as string[]).concat(prev as string | string[], val);
  }
  return { positional, flags };
}

/** Runs the CLI and returns an exit code. */
export async function run(argv: string[], ctx: Context = createContext()): Promise<number> {
  const { positional, flags } = parseArgs(argv);
  const [cmd, ...args] = positional;
  if (flags.port && typeof flags.port === 'string') ctx = { ...ctx, port: Number(flags.port) || ctx.port };
  switch (cmd) {
    case 'init': return init(ctx);
    case 'start': return start(ctx, flags);
    case 'status': return status(ctx);
    case 'memory': return memory(ctx, args, flags);
    case 'policy': return policy(ctx, args, flags);
    case 'approve': return decide(ctx, 'allow', args[0], flags);
    case 'deny': return decide(ctx, 'deny', args[0], flags);
    case 'uninstall': return uninstall(ctx);
    case 'integrations': return integrationsCmd(ctx, args, flags);
    case 'share': return share(ctx, args, flags);
    case 'export': return exportCmd(ctx, args, flags);
    case 'audit': return auditCmd(ctx, args, flags);
    case 'team': return teamCmd(ctx, args);
    case 'slack': return slackCmd(ctx, args, flags);
    case 'spec': return specCmd(ctx, args);
    case 'pack': return packCmd(ctx, args, flags);
    case 'sync': return syncCmd(ctx, args, flags);
    case 'server': return serverCmd(ctx, args);
    case 'models': return modelsCmd(ctx, args);
    case 'budget': return budgetCmd(ctx, args);
    case 'autostart': return autostartCmd(ctx, args);
    case 'stop': return stopCmd(ctx);
    case 'tui': {
      const { parseTuiArgs, runTui } = await import('@agent-city/ui-2d/tui');
      await runTui(parseTuiArgs(args));
      return 0;
    }
    case undefined: case 'help':
      ctx.log(ctx.t('usage'));
      return 0;
    default:
      if (flags.help || flags.h) { ctx.log(ctx.t('usage')); return 0; }
      ctx.error(ctx.t('unknownCommand', cmd));
      ctx.log(ctx.t('usage'));
      return 1;
  }
}
