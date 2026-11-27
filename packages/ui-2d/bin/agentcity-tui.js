#!/usr/bin/env node
import process from 'node:process';
import { runTui } from '../dist/tui/index.js';
const args = process.argv.slice(2);
runTui({ url: args.find((a) => !a.startsWith('--')), demo: args.includes('--demo'), lang: args.includes('--en') ? 'en' : undefined });
