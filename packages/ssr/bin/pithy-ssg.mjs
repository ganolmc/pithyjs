#!/usr/bin/env node
import { fileURLToPath } from 'url';
import { dirname, resolve } from 'path';
import { execFileSync } from 'child_process';

const __dirname = dirname(fileURLToPath(import.meta.url));
const cli = resolve(__dirname, '..', 'dist', 'build', 'cli.js');

// `execFileSync` THROWS on a non-zero status, and an uncaught throw here prints
// ~20 lines of Node internals plus the spawn options — burying the message the
// CLI just took care to word. Every non-zero path was affected: a rejected
// `--flag=value`, a design-system build failure, a strict route failure. The
// child already reported itself on inherited stdio; this process only has to
// carry its status out.
try {
  execFileSync('node', [cli, ...process.argv.slice(2)], {
    cwd: process.cwd(),
    stdio: 'inherit',
  });
} catch (err) {
  // A signal death has no numeric status; 1 is the honest fallback.
  process.exit(typeof err?.status === 'number' ? err.status : 1);
}
