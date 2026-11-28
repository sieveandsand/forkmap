/* global console */
// Regenerate skills/forkmap/SKILL.md from the built CLI.
// The CLI test suite fails while the committed skill differs from what this writes.
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SKILL_PATH, skillMarkdown } from '../dist/skill.js';

const target = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', SKILL_PATH);
mkdirSync(dirname(target), { recursive: true });
writeFileSync(target, skillMarkdown());
console.log(`skill: wrote ${SKILL_PATH}`);
