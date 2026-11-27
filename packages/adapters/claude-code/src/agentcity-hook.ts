#!/usr/bin/env node
// Kept tiny: enable Node's on-disk compile cache (Node >= 22.1) before loading the hook so startup stays fast.
import module from 'node:module';

try {
  (module as { enableCompileCache?: () => unknown }).enableCompileCache?.();
} catch {
  /* optional */
}

try {
  const { readStdin, runHook } = await import('./hook.js');
  const r = await runHook(process.argv[2] ?? '', await readStdin());
  process.exitCode = 0;
  // Exit explicitly so a still-open stdin pipe never keeps the hook alive.
  if (r.stdout) process.stdout.write(r.stdout, () => process.exit(0));
  else process.exit(0);
} catch {
  /* never break the agent */
  process.exit(0);
}
