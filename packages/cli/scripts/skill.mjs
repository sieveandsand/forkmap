/* global console, process */
// Regenerate skills/forkmap/SKILL.md from the built CLI, or check it is current with --check.
// The CLI test suite runs the same comparison, so CI fails when the committed skill is stale.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SKILL_PATH, skillMarkdown } from '../dist/skill.js';

const target = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', SKILL_PATH);
const next = skillMarkdown();
if (process.argv.includes('--check')) {
  let current = '';
  try {
    current = readFileSync(target, 'utf8');
  } catch {
    // A missing file is stale too.
  }
  if (current !== next) {
    console.log(`error: ${SKILL_PATH} is stale\nhelp[1]: Run \`pnpm --filter forkmap skill\``);
    process.exitCode = 1;
  } else {
    console.log(`skill: ${SKILL_PATH} is current`);
  }
} else {
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, next);
  console.log(`skill: wrote ${SKILL_PATH}`);
}
