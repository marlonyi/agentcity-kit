#!/usr/bin/env node
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { createServer } from './server.js';

// Never crash the host agent: log to stderr only (stdout is the MCP channel).
process.on('uncaughtException', (err) => { process.stderr.write(`[agentcity-mcp] ${err.message}\n`); });
process.on('unhandledRejection', (err) => { process.stderr.write(`[agentcity-mcp] ${String(err)}\n`); });

const { server } = createServer();
await server.connect(new StdioServerTransport());
