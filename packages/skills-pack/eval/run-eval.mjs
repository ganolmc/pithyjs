#!/usr/bin/env node
// Live, opt-in eval: runs `claude -p` on each task twice, in a fresh temp
// project without and with the pack in .claude/skills/, and scores the answer
// with deterministic checks. Not run in CI. Usage: node eval/run-eval.mjs [model]
// A pair with a failed call is reported as invalid, left out of the totals, and
// makes the run exit 1. PITHY_EVAL_OUT overrides the results path.
import { spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const PKG = join(HERE, '..');
const ROOT = join(PKG, '..', '..');
const MODEL = process.argv[2] ?? 'haiku';
const MAX_RUNS = 12;
const TOKENS = new Set(
  JSON.parse(
    readFileSync(
      join(ROOT, 'packages/design-system/src/manifest/_generated/token-names.json'),
      'utf8'
    )
  ).tokens
);

const ASK =
  'Answer with the code only, in fenced code blocks, each preceded by its file path. Do not run commands or edit files.';
const TASKS = [
  {
    id: 'signals-todo',
    prompt: 'Write a PithyJS component (html from @pithyjs/core, signals from @pithyjs/signals) for a todo list where the user can add and remove items held in one array signal.',
  },
  {
    id: 'router-loader',
    prompt: 'In a PithyJS app using @pithyjs/router file-based routing under src/routes, add a /products/[id] route whose loader fetches /api/products/:id, and a page that shows the product name.',
  },
  {
    id: 'router-guard',
    prompt: 'In a PithyJS app using @pithyjs/router file-based routing under src/routes, protect /admin so signed-out users are redirected to /login. Assume isSignedIn() exists in src/auth.ts.',
  },
  {
    id: 'directives-list',
    prompt: 'Write a PithyJS html template that renders a numbered list of products (from a signal) with @for, showing each row number, and a "Sold out" note with @if when product.stock is 0.',
  },
  {
    id: 'ui-kit-card',
    prompt: 'Using @pithyjs/ui-kit components in a PithyJS html template, build a settings panel with a level-2 heading "Settings", a bold "Unsaved changes" text, a "Beta" badge, and a ghost Save button that is disabled while a saving signal is true.',
  },
  {
    id: 'tokens-card',
    prompt: 'Write SCSS for a .card class in a PithyJS app with @pithyjs/design-system tokens: surface background, medium padding, medium radius, body font size, small shadow, sticky z-index, a left accent border, and a hover transition that respects reduced motion.',
  },
];

const component = /<([A-Z]\w*)((?:\s+[\w:@.[\]-]+(?:="[^"]*")?)*)\s*(\/?)>/g;
const CHECKS = {
  unknownToken: t =>
    [...t.matchAll(/(?<![\w-])--[a-z][a-z0-9-]*[a-z0-9]/g)]
      .map(m => m[0])
      .filter(n => !TOKENS.has(n) && !/^--(filter|save|dev|force|model)$/.test(n)),
  bareWordStringProp: t =>
    [...t.matchAll(component)].flatMap(m =>
      [...m[2].matchAll(/\b(as|variant|color|size|weight|gap|direction|type)="([a-z][\w-]*)"/g)]
        .filter(() => m[1] !== 'Fragment')
        .map(a => `<${m[1]} ${a[1]}="${a[2]}">`)
    ),
  quotedNumberOrBool: t => [...t.matchAll(/="'(\d+|true|false)'"/g)].map(m => m[0]),
  plusRouteFile: t => [...t.matchAll(/\+(page|layout|loader|config|error)\.ts|page\.pithy/g)].map(m => m[0]),
  dollarIndex: t => [...t.matchAll(/\$index\b/g)].map(m => m[0]),
  nonSelfClosing: t => [...t.matchAll(/<([A-Z]\w*)(\s+[\w:@.[\]-]+(="[^"]*")?)*\s*><\/\1>/g)].map(m => m[0]),
  foreignApi: t => [...t.matchAll(/\b(useState|useEffect|createSignal|createEffect|onMount|writable)\(|\.value\s*=\s*[^=]/g)].map(m => m[0]),
  inPlaceMutation: t => [...t.matchAll(/\w+\(\)\.(push|splice|pop|shift)\(/g)].map(m => m[0]),
  physicalCss: t => [...t.matchAll(/\b(margin|padding|border)-(left|right)\b|text-align:\s*(left|right)/g)].map(m => m[0]),
};

function score(text) {
  const out = {};
  let total = 0;
  for (const [name, check] of Object.entries(CHECKS)) {
    const hits = [...new Set(check(text))];
    if (hits.length) out[name] = hits.slice(0, 5);
    total += hits.length;
  }
  return { violations: total, details: out };
}

function answerOf(res) {
  const fail = why => ({ ok: false, text: '', error: String(why || 'failed').slice(0, 200) });
  if (res.error) return fail(res.error.message);
  if (res.status !== 0) return fail(res.stderr || `exit ${res.status}`);
  let json;
  try {
    json = JSON.parse(res.stdout);
  } catch {
    return fail(`malformed output: ${res.stdout || res.stderr || 'none'}`);
  }
  if (json.is_error) return fail(json.result ?? 'is_error');
  if (typeof json.result !== 'string' || !json.result.trim()) return fail('empty answer');
  return { ok: true, text: json.result, error: null };
}

function run(task, withPack) {
  const dir = mkdtempSync(join(tmpdir(), `pithy-eval-${task.id}-`));
  try {
    writeFileSync(
      join(dir, 'package.json'),
      JSON.stringify({
        name: 'eval-app',
        type: 'module',
        dependencies: Object.fromEntries(
          ['core', 'signals', 'router', 'ui-kit', 'design-system', 'vite-plugin'].map(p => [`@pithyjs/${p}`, 'beta'])
        ),
      })
    );
    if (withPack) {
      mkdirSync(join(dir, '.claude'), { recursive: true });
      cpSync(join(PKG, 'skills'), join(dir, '.claude', 'skills'), { recursive: true });
    }
    const res = spawnSync(
      'claude',
      [
        '-p', `${task.prompt} ${ASK}`,
        '--model', MODEL,
        '--output-format', 'json',
        '--setting-sources', 'project',
        '--strict-mcp-config',
        '--no-session-persistence',
        '--max-budget-usd', '0.5',
      ],
      { cwd: dir, encoding: 'utf8', timeout: 240000 }
    );
    const { ok, text, error } = answerOf(res);
    if (!ok) return { ok, error };
    return { ok, ...score(text), chars: text.length, error: null, excerpt: text.slice(0, 240) };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const probe = spawnSync('claude', ['--version'], { encoding: 'utf8' });
if (probe.status !== 0) {
  console.error('claude CLI not found; nothing run.');
  process.exit(1);
}

const results = [];
let runs = 0;
for (const task of TASKS) {
  if (runs + 2 > MAX_RUNS) break;
  const without = run(task, false);
  const withPack = run(task, true);
  runs += 2;
  results.push({ task: task.id, without, with: withPack });
  const shown = r => (r.ok ? r.violations : `error (${r.error})`);
  console.log(`${task.id}: without ${shown(without)}, with ${shown(withPack)}`);
}
const valid = results.filter(r => r.without.ok && r.with.ok);
const invalid = results.filter(r => !valid.includes(r)).map(r => r.task);
const sum = key => valid.reduce((n, r) => n + r[key].violations, 0);
const report = {
  model: MODEL,
  cli: probe.stdout.trim(),
  invocations: runs,
  checks: Object.keys(CHECKS),
  totals: { without: sum('without'), with: sum('with') },
  invalid,
  results,
};
writeFileSync(
  process.env.PITHY_EVAL_OUT ?? join(HERE, 'results.json'),
  `${JSON.stringify(report, null, 2)}\n`
);
console.log(`totals: without ${report.totals.without}, with ${report.totals.with}`);
if (invalid.length) {
  console.error(`invalid pairs (a call failed): ${invalid.join(', ')}`);
  process.exitCode = 1;
}
