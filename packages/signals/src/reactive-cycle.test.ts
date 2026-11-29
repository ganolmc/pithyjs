import { describe, it, expect } from 'vitest';
import { buildSync } from 'esbuild';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const CHILD_TIMEOUT_MS = 40_000;

function runIsolated(
  body: string,
  { dev = false, timeout = CHILD_TIMEOUT_MS } = {}
) {
  const dir = mkdtempSync(join(tmpdir(), 'pithy-signals-cycle-'));
  try {
    const [bundle] = buildSync({
      entryPoints: [fileURLToPath(new URL('./index.ts', import.meta.url))],
      bundle: true,
      format: 'esm',
      write: false,
      define: {
        __PITHY_TEST__: 'false',
        ...(dev ? { 'import.meta.env': '{"DEV":true}' } : {}),
      },
      logLevel: 'silent',
    }).outputFiles;
    writeFileSync(join(dir, 'signals.mjs'), bundle.text);
    writeFileSync(
      join(dir, 'run.mjs'),
      `import { signal, effect, batch, untrack } from './signals.mjs';

const frames = (k, fn) => (k > 0 ? frames(k - 1, fn) : fn());
const stackLimit = () => {
  let low = 0;
  let high = 1_000_000;
  while (low < high) {
    const mid = Math.ceil((low + high) / 2);
    try {
      frames(mid, () => {});
      low = mid;
    } catch {
      high = mid - 1;
    }
  }
  return low;
};
let runs = 0;
const cycle = (hop, trigger) => {
  const on = signal(false);
  const s = signal(0);
  const disposers = [];
  for (let i = 0; i < 2; i++) {
    disposers.push(
      effect(() => {
        runs++;
        if (on()) hop(() => s.set(s() + 1));
      })
    );
  }
  try {
    trigger(() => on.set(true));
  } catch {}
  for (const dispose of disposers) dispose();
};
const ring = (size, subscribers) => {
  const on = signal(false);
  const signals = Array.from({ length: size }, () => signal(0));
  const disposers = [];
  for (let i = 0; i < size; i++) {
    for (let j = 0; j < subscribers; j++) {
      disposers.push(
        effect(() => {
          runs++;
          if (on() && signals[i]() >= 0) {
            const next = signals[(i + 1) % size];
            next.set(untrack(next) + 1);
          }
        })
      );
    }
  }
  try {
    on.set(true);
  } catch {}
  for (const dispose of disposers) dispose();
};
${body}
console.log(runs > 2 ? 'cycled and returned' : 'never cycled');
`
    );
    return spawnSync(process.execPath, [join(dir, 'run.mjs')], {
      encoding: 'utf8',
      env: {},
      timeout,
      killSignal: 'SIGKILL',
    });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

describe('a reactive cycle whose effects let the overflow propagate returns', () => {
  it('when every hop costs hundreds of stack frames', () => {
    const result = runIsolated(
      'cycle(step => frames(300, step), start => start());'
    );

    expect(result.signal).toBeNull();
    expect(result.stdout).toBe('cycled and returned\n');
  }, 60_000);

  it('when the cycle starts with little stack left', () => {
    const result = runIsolated(`
const low = stackLimit();
for (let padding = low / 2; padding <= low * 3; padding += 25) {
  cycle(step => step(), start => frames(padding, start));
}
`);

    expect(result.signal).toBeNull();
    expect(result.stdout).toBe('cycled and returned\n');
  }, 60_000);

  it('around a ring of signals or of listeners, with several subscribers each', () => {
    const result = runIsolated(`
ring(12, 5);
const listened = Array.from({ length: 12 }, () => signal(0));
listened.forEach((s, i) => {
  for (let j = 0; j < 5; j++) {
    s.subscribe(value => {
      runs++;
      const next = listened[(i + 1) % listened.length];
      if (value > 0) next.set(untrack(next) + 1);
    });
  }
});
try {
  listened[0].set(1);
} catch {}
const heavy = Array.from({ length: 12 }, () => signal(0));
heavy.forEach((s, i) => {
  for (let j = 0; j < 5; j++) {
    s.subscribe(value => {
      runs++;
      const next = heavy[(i + 1) % heavy.length];
      if (value > 0) frames(300, () => next.set(untrack(next) + 1));
    });
  }
});
try {
  heavy[0].set(1);
} catch {}
const costly = Array.from({ length: 12 }, () => signal(0));
const started = signal(false);
costly.forEach((s, i) => {
  for (let j = 0; j < 5; j++) {
    effect(() => {
      runs++;
      if (!started() || s() < 0) return;
      const next = costly[(i + 1) % costly.length];
      frames(300, () => next.set(untrack(next) + 1));
    });
  }
});
try {
  started.set(true);
} catch {}
`);

    expect(result.signal).toBeNull();
    expect(result.stdout).toBe('cycled and returned\n');
  }, 60_000);
});

describe('a reactive cycle whose effects catch their own error', () => {
  const swallowing = `
const on = signal(false);
const s = signal(0);
for (let i = 0; i < 5; i++) {
  effect(() => {
    runs++;
    try {
      if (on()) s.set(s() + 1);
    } catch {}
  });
}
on.set(true);
`;
  const warnings = (stderr: string) =>
    stderr.match(/\[PithyJS\] A signal write is nested/g);

  it('warns once in development, whether or not it returns', () => {
    const result = runIsolated(swallowing, { dev: true, timeout: 2_000 });

    expect(warnings(result.stderr)).toHaveLength(1);
  }, 30_000);

  it('does not warn in a production build', () => {
    const result = runIsolated(swallowing, { timeout: 2_000 });

    expect(result.stderr).toBe('');
    expect(
      result.signal === 'SIGKILL' || result.stdout === 'cycled and returned\n'
    ).toBe(true);
  }, 30_000);
});
