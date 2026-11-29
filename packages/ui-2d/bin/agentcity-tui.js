#!/usr/bin/env node
import process from 'node:process';
import { parseTuiArgs, runTui } from '../dist/tui/index.js';
runTui(parseTuiArgs(process.argv.slice(2))).catch((err) => {
  process.stderr.write(`agentcity-tui: ${err instanceof Error ? err.message : String(err)}\n`);
  process.exitCode = 1;
});
