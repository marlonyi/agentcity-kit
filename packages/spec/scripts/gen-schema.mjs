// Generates schema/agent-event.schema.json (JSON Schema 2019-09) from the zod source of truth.
// `pnpm --filter @agent-city/spec schema` after changing src/schema.ts; a test fails if the file drifts.
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { zodToJsonSchema } from 'zod-to-json-schema';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
export const SCHEMA_FILE = path.join(root, 'schema', 'agent-event.schema.json');

/** @param {{ AgentEventSchema: import('zod').ZodTypeAny, SUPPORTED_VERSIONS: readonly string[] }} spec */
export function buildJsonSchema(spec) {
  const body = zodToJsonSchema(spec.AgentEventSchema, { target: 'jsonSchema2019-09', $refStrategy: 'none' });
  delete body.$schema;
  return {
    $schema: 'https://json-schema.org/draft/2019-09/schema',
    // A URN, not a URL: the identifier does not depend on any domain.
    $id: `urn:agentcity:schema:agent-event:${spec.SUPPORTED_VERSIONS.at(-1)}`,
    title: 'AgentCity event',
    description: 'One event emitted by a coding agent adapter. Source of truth: packages/spec/src/schema.ts (zod). Spec: docs/spec/eventos.md',
    ...body,
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const spec = await import(pathToFileURL(path.join(root, 'dist', 'index.js')).href);
  fs.mkdirSync(path.dirname(SCHEMA_FILE), { recursive: true });
  fs.writeFileSync(SCHEMA_FILE, JSON.stringify(buildJsonSchema(spec), null, 2) + '\n');
  console.log(`wrote ${path.relative(process.cwd(), SCHEMA_FILE)}`);
}
