#!/usr/bin/env node
// Answer `--version` before loading the command graph: this file imports only the dependency-free
// fast path and the leaf version module, and loads everything else on demand.
import { tryFastPath } from 'axi-sdk-js/fast-path';
import { VERSION } from '../version.js';

if (!tryFastPath(process.argv.slice(2), { version: VERSION })) {
  const { main } = await import('../program.js');
  await main();
}
