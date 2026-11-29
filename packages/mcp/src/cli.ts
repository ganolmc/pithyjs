#!/usr/bin/env node
/** @codex { "id": "pithy.mcp.cli", "title": "pithy-mcp CLI", "category": "feature", "risk": "medium" } */

import { Console } from 'node:console';
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';

import {
  buildKnowledge,
  findRepoRoot,
  loadSnapshot,
  type Knowledge,
} from './knowledge.js';
import { refreshing } from './refresh.js';
import { connectPithyServer, createPithyServer } from './server.js';
import { installSkills, skillsMismatch } from './skills.js';
import { jsonlLogger } from './usage.js';

const SKILLS_USAGE = `Usage: pithy-mcp skills install [--dir <project>] [--force]

  Copies the bundled PithyJS agent skills into <project>/.claude/skills.
  --dir <project>  The project root; default: the working directory.
  --force          Install even when the project's @pithyjs packages are on
                   another release line than the skills, or not installed.`;

const USAGE = `Usage: pithy-mcp [--source=snapshot|repo] [--root <dir>]
       pithy-mcp skills install [--dir <project>] [--force]

  --source=snapshot  Answer from the bundled snapshot of the published packages (default).
  --source=repo      Read a PithyJS checkout live, every package included.
  --root <dir>       The checkout for --source=repo; default: the nearest
                     directory above the working directory with codex.index.json.

  PITHY_MCP_LOG=<file>  Append one JSON line per tool call to <file>: tool,
                     outcome, timing and lookup text, never code or CSS.
                     Nothing is sent anywhere. \`off\` (or unset) logs nothing.`;

// stdout carries JSON-RPC only; anything a dependency logs goes to stderr.
globalThis.console = new Console({
  stdout: process.stderr,
  stderr: process.stderr,
});

function skills(args: string[]): number {
  let parsed;
  try {
    parsed = parseArgs({
      args,
      options: {
        dir: { type: 'string' },
        force: { type: 'boolean', default: false },
        help: { type: 'boolean', short: 'h' },
      },
      allowPositionals: true,
      strict: true,
    });
  } catch (e) {
    console.error(`${(e as Error).message}\n\n${SKILLS_USAGE}`);
    return 2;
  }
  const { values, positionals } = parsed;
  if (values.help) {
    console.error(SKILLS_USAGE);
    return 0;
  }
  if (positionals.length !== 1 || positionals[0] !== 'install') {
    console.error(SKILLS_USAGE);
    return 2;
  }
  const r = installSkills({
    projectDir: values.dir ?? process.cwd(),
    force: values.force,
  });
  console.error(r.message);
  return r.ok ? 0 : 1;
}

async function main(): Promise<number> {
  const argv = process.argv.slice(2);
  if (argv[0] === 'skills') return skills(argv.slice(1));

  let values: { source?: string; root?: string; help?: boolean };
  try {
    ({ values } = parseArgs({
      options: {
        source: { type: 'string', default: 'snapshot' },
        root: { type: 'string' },
        help: { type: 'boolean', short: 'h' },
      },
      strict: true,
    }));
  } catch (e) {
    console.error(`${(e as Error).message}\n\n${USAGE}`);
    return 2;
  }
  if (values.help) {
    console.error(USAGE);
    return 0;
  }
  if (values.source !== 'snapshot' && values.source !== 'repo') {
    console.error(`Unknown --source "${values.source}".\n\n${USAGE}`);
    return 2;
  }

  let knowledge: Knowledge;
  let current: Knowledge | (() => Promise<Knowledge>);
  if (values.source === 'repo') {
    const root = values.root
      ? resolve(values.root)
      : findRepoRoot(process.cwd());
    if (!root) {
      console.error(
        'pithy-mcp: no codex.index.json at or above the working directory; pass --root <checkout>.'
      );
      return 1;
    }
    try {
      knowledge = await buildKnowledge(root, 'all');
    } catch (e) {
      console.error(`pithy-mcp: cannot read ${root}: ${(e as Error).message}`);
      return 1;
    }
    // An edit reaches the next call; no restart.
    current = refreshing(knowledge, () => buildKnowledge(root, 'all'));
  } else {
    knowledge = loadSnapshot();
    current = knowledge;
  }

  const logEnv = process.env.PITHY_MCP_LOG;
  const logFile = logEnv === 'off' ? undefined : logEnv;
  await connectPithyServer(
    createPithyServer(current, {
      mode: values.source,
      log: logFile ? jsonlLogger(resolve(logFile)) : undefined,
    }),
    new StdioServerTransport()
  );
  console.error(
    `pithy-mcp ready (${knowledge.scope === 'all' ? 'repo' : 'snapshot'}: ${knowledge.entries.length} entries, ${knowledge.components.length} components${logFile ? `; usage log ${resolve(logFile)}` : ''})`
  );
  const skew = skillsMismatch(process.cwd());
  if (skew) console.error(skew);
  return -1;
}

main().then(
  code => {
    if (code >= 0) process.exit(code);
  },
  e => {
    console.error(e);
    process.exit(1);
  }
);
