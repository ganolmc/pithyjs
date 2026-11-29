import { setFlagsFromString } from 'node:v8';
import { runInNewContext } from 'node:vm';
import { expect } from 'vitest';

interface WeakRefLike<T extends object> {
  deref(): T | undefined;
}

type WeakRefConstructor = new <T extends object>(target: T) => WeakRefLike<T>;

export interface RetentionScenario {
  /** Watched weakly. Every other reference `build` created is dropped. */
  readonly target: object;
  /** Kept alive across the check, standing in for what a real caller holds. */
  readonly hold?: unknown;
}

const ATTEMPTS = 5;

/**
 * A vitest worker gets no `--expose-gc`: `poolOptions.execArgv` in a package
 * config does not reach a root workspace run, so plumbing the flag would leave
 * this suite skipped under `pnpm test` — dark by default, which is the failure
 * this layer exists to end. Setting the flag on the isolate and reading `gc`
 * out of a fresh context needs no launcher cooperation.
 */
function acquireCollector(): () => void {
  const exposed = (globalThis as { gc?: () => void }).gc;
  if (exposed) return exposed;
  setFlagsFromString('--expose-gc');
  const collector = runInNewContext('gc') as () => void;
  // A vitest worker is reused across test files, so the flag would otherwise
  // outlive this module and hand `gc` to everything else that lands on it.
  // Verified that the captured function keeps working afterwards.
  setFlagsFromString('--no-expose-gc');
  return collector;
}

const collect = acquireCollector();

const WeakRefCtor = (globalThis as unknown as { WeakRef: WeakRefConstructor })
  .WeakRef;

/**
 * Module scope, and read back when it is cleared: a local would be a dead
 * store the moment the check stops looking at it, and V8 would be entitled to
 * drop a dead store — at which point every scenario measures a caller that let
 * go.
 */
const holding: unknown[] = [];

/**
 * Runs `build` in a frame that dies on return, so the only surviving references
 * to its scenario are the ones the scenario itself established.
 */
function capture(build: () => RetentionScenario): WeakRefLike<object> {
  const scenario = build();
  holding.push(scenario.hold);
  return new WeakRefCtor(scenario.target);
}

/**
 * `deref()` keeps its target alive for the remainder of the current job, so the
 * yield has to come before the collection, not after it — checking in the same
 * turn reports everything as retained and every assertion here passes or fails
 * for the wrong reason.
 */
async function becameUnreachable(ref: WeakRefLike<object>): Promise<boolean> {
  for (let attempt = 0; attempt < ATTEMPTS; attempt += 1) {
    await new Promise(resolve => setTimeout(resolve, 0));
    collect();
    if (!ref.deref()) return true;
  }
  return false;
}

export async function expectCollected(
  build: () => RetentionScenario
): Promise<void> {
  const ref = capture(build);
  try {
    expect(
      await becameUnreachable(ref),
      `target was still reachable after ${ATTEMPTS} collections`
    ).toBe(true);
  } finally {
    holding.length = 0;
  }
}

export async function expectRetained(
  build: () => RetentionScenario
): Promise<void> {
  const ref = capture(build);
  try {
    expect(
      await becameUnreachable(ref),
      'target was collected, but this scenario pins deliberate retention'
    ).toBe(false);
  } finally {
    holding.length = 0;
  }
}
