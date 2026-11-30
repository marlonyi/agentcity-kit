#!/usr/bin/env node
import process from 'node:process';
import console from 'node:console';
import { serverOptionsFromEnv } from './config.js';
import { startTeamServer } from './server.js';

/** `agentcity-server`: runs the self-hosted team server from environment variables (see config.ts). */
const { options, missing, invalid } = serverOptionsFromEnv(process.env);
if (!options) {
  if (missing.length) console.error(`Missing configuration: ${missing.join(', ')}`);
  for (const i of invalid) console.error(`Invalid configuration: ${i}`);
  console.error('See the "Team server" documentation (apps/docs/src/servidor.md).');
  process.exit(1);
}
try {
  const s = await startTeamServer(options);
  console.log(`AgentCity team server on port ${s.port}, public URL ${s.url}`);
  const stop = (): void => { void s.close().finally(() => process.exit(0)); };
  process.once('SIGINT', stop);
  process.once('SIGTERM', stop);
} catch (e) {
  console.error(`Could not start: ${(e as Error).message}`);
  process.exit(1);
}
