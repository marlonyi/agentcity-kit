#!/usr/bin/env node
import { startProxy } from './proxy.js';

const i = process.argv.indexOf('--port');
const port = i > 0 ? Number(process.argv[i + 1]) : undefined;

startProxy({ port }).then(
  (p) => {
    console.log(`agentcity-proxy listening on ${p.url}`);
    console.log(`  OpenAI:    OPENAI_BASE_URL=${p.url}/v1`);
    console.log(`  Anthropic: ANTHROPIC_BASE_URL=${p.url}`);
    const stop = () => void p.close().then(() => process.exit(0));
    process.on('SIGINT', stop);
    process.on('SIGTERM', stop);
  },
  (e: unknown) => {
    console.error(`agentcity-proxy: ${e instanceof Error ? e.message : String(e)}`);
    process.exit(1);
  },
);
