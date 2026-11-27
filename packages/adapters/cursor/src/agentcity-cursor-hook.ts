#!/usr/bin/env node
import { allowOutput, readStdin, runHook } from './hook.js';

const event = process.argv[2] ?? '';

function finish(out: unknown): void {
  process.exitCode = 0;
  // Exit explicitly so a still-open stdin pipe never keeps the hook alive.
  if (out) process.stdout.write(JSON.stringify(out), () => process.exit(0));
  else process.exit(0);
}

readStdin()
  .then((raw) => runHook(event, raw))
  .then(finish, () => finish(allowOutput(event)));
