import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import * as current from '../src/signal';
import * as reference from './reference/signal';
import { assertInvariants } from '../src/testing';

type Implementation = Pick<
  typeof current,
  'signal' | 'effect' | 'batch' | 'untrack' | 'onCleanup'
> & {
  computed: <T>(compute: () => T) => () => T;
};

type Node =
  | { readonly kind: 'signal'; readonly initial: number }
  | {
      readonly kind: 'computed';
      readonly reads: readonly number[];
      readonly alternate: readonly number[];
      readonly gate: number | null;
      readonly offset: number;
      readonly throwOnce: boolean;
    };

interface Watcher {
  readonly reads: readonly number[];
  readonly nested: boolean;
  readonly write: {
    readonly target: number;
    readonly delta: number;
    readonly batched: boolean;
  } | null;
}

type Write = { readonly target: number; readonly value: number };

type Op =
  | ({ readonly kind: 'set' } & Write)
  | {
      readonly kind: 'batch';
      readonly writes: readonly Write[];
      readonly nested: boolean;
    }
  | { readonly kind: 'watch'; readonly watcher: Watcher }
  | { readonly kind: 'dispose'; readonly target: number }
  | { readonly kind: 'listen'; readonly target: number; readonly reads: number }
  | { readonly kind: 'arm'; readonly target: number }
  | { readonly kind: 'disarm'; readonly target: number };

interface Program {
  readonly nodes: readonly Node[];
  readonly watchers: readonly Watcher[];
  readonly ops: readonly Op[];
}

class Planned extends Error {}
class Runaway extends Error {}

const RUN_CAP = 500;
const DEPTH_CAP = 64;
const DEADLINE_MS = 2_000;

const overflowed = (error: unknown): boolean =>
  error instanceof RangeError && /call stack/.test(error.message);

interface Glitch {
  readonly op: number;
  readonly node: number;
  readonly got: number;
  readonly want: number;
}

interface Outcome {
  readonly runaway: number | null;
  readonly glitches: readonly Glitch[];
  readonly reruns: readonly { readonly op: number; readonly runs: number }[];
  readonly lost: readonly number[];
  readonly unsettled: readonly {
    readonly op: number;
    readonly watcher: number;
  }[];
  readonly stale: readonly Glitch[];
}

interface Live {
  readonly watcher: Watcher;
  dispose: (() => void) | null;
  armed: boolean;
  runs: number;
  childRuns: number;
  threw: boolean;
  seen: readonly number[] | null;
}

function play(
  api: Implementation,
  program: Program,
  audit: boolean,
  cleanupThrows = true
): Outcome {
  const shadow: number[] = [];
  const handles: (() => number)[] = [];
  const writers: ((value: number) => void)[] = [];
  const signals: number[] = [];
  const lives: Live[] = [];
  const effects: (() => void)[] = [];
  const offs: (() => void)[] = [];
  const glitches: Glitch[] = [];
  const reruns: { op: number; runs: number }[] = [];
  const lost: number[] = [];
  const unsettled: { op: number; watcher: number }[] = [];
  const stale: Glitch[] = [];
  const spent = new Set<number>();
  let cleanupThrew = false;
  const started = Date.now();
  let opIndex = -1;
  let runsThisOp = 0;
  let depth = 0;
  let runaway: number | null = null;

  const pick = (list: readonly number[], index: number): number | undefined =>
    list.length > 0 ? list[index % list.length] : undefined;

  const model = (index: number, values = shadow): number => {
    const node = program.nodes[index];
    if (node.kind === 'signal') return values[index];
    const flipped = node.gate !== null && model(node.gate, values) % 2 === 1;
    return (flipped ? node.alternate : node.reads).reduce(
      (sum, read) => sum + model(read, values),
      node.offset
    );
  };

  const write = (target: number, value: number): void => {
    shadow[target] = value;
    writers[target](value);
  };

  program.nodes.forEach((node, index) => {
    if (node.kind === 'signal') {
      const source = api.signal(node.initial);
      shadow[index] = node.initial;
      handles[index] = source;
      writers[index] = value => source.set(value);
      signals.push(index);
      return;
    }
    handles[index] = api.computed(() => {
      runsThisOp += 1;
      if (runsThisOp > RUN_CAP * 4) {
        runaway ??= opIndex;
        throw new Runaway();
      }
      const flipped = node.gate !== null && handles[node.gate]() % 2 === 1;
      const value = (flipped ? node.alternate : node.reads).reduce(
        (sum, read) => sum + handles[read](),
        node.offset
      );
      if (cleanupThrows && node.throwOnce && !spent.has(index)) {
        api.onCleanup(() => {
          if (spent.has(index)) return;
          spent.add(index);
          cleanupThrew = true;
          throw new Planned();
        });
      }
      return value;
    });
  });

  const observe = (reads: readonly number[]): number[] =>
    reads.map(read => {
      const got = handles[read]();
      const want = model(read);
      if (got !== want) glitches.push({ op: opIndex, node: read, got, want });
      return got;
    });

  const watch = (watcher: Watcher): void => {
    const live: Live = {
      watcher,
      dispose: null,
      armed: false,
      runs: 0,
      childRuns: 0,
      threw: false,
      seen: null,
    };
    lives.push(live);
    const target =
      watcher.write === null ? undefined : pick(signals, watcher.write.target);
    live.dispose = api.effect(() => {
      depth += 1;
      try {
        body();
      } finally {
        depth -= 1;
      }
    });

    function body(): void {
      runsThisOp += 1;
      live.runs += 1;
      if (
        runaway !== null ||
        runsThisOp > RUN_CAP ||
        depth > DEPTH_CAP ||
        Date.now() - started > DEADLINE_MS
      ) {
        runaway ??= opIndex;
        throw new Runaway();
      }
      const seen = observe(watcher.reads);
      live.seen = seen;
      if (watcher.nested) {
        effects.push(
          api.effect(() => {
            live.childRuns += 1;
            observe(watcher.reads);
          })
        );
      }
      if (live.armed) {
        live.threw = true;
        throw new Planned();
      }
      if (target === undefined || watcher.write === null) return;
      const sum = seen.reduce((total, value) => total + value, 0);
      const next = (sum + watcher.write.delta) % 4;
      if (watcher.write.batched) api.batch(() => write(target, next));
      else write(target, next);
    }
    effects.push(live.dispose);
  };

  const settle = (): void => {
    program.nodes.forEach((node, at) => {
      if (node.kind !== 'computed') return;
      let got: number;
      try {
        got = api.untrack(handles[at]);
      } catch (error) {
        if (error instanceof Planned) return;
        throw error;
      }
      const want = model(at);
      if (got !== want) stale.push({ op: opIndex, node: at, got, want });
    });
    for (const [index, live] of lives.entries()) {
      if (!live.dispose || live.seen === null) continue;
      const want = live.watcher.reads.map(read => model(read));
      if (want.some((value, at) => value !== live.seen?.[at])) {
        unsettled.push({ op: opIndex, watcher: index });
      }
    }
  };

  const apply = (op: Op): void => {
    switch (op.kind) {
      case 'set': {
        const target = pick(signals, op.target);
        if (target !== undefined) write(target, op.value);
        return;
      }
      case 'batch': {
        const writeAll = (entries: readonly Write[]): void => {
          for (const entry of entries) {
            const target = pick(signals, entry.target);
            if (target !== undefined) write(target, entry.value);
          }
        };
        api.batch(() => {
          const split = op.nested ? Math.ceil(op.writes.length / 2) : 0;
          writeAll(op.writes.slice(0, split));
          api.batch(() => writeAll(op.writes.slice(split)));
          for (let at = program.nodes.length - 1; at >= 0; at -= 1) {
            if (program.nodes[at].kind !== 'computed') continue;
            const got = api.untrack(handles[at]);
            const want = model(at);
            if (got !== want) {
              glitches.push({ op: opIndex, node: at, got, want });
            }
          }
        });
        return;
      }
      case 'watch':
        watch(op.watcher);
        return;
      case 'dispose': {
        const alive = lives.filter(candidate => candidate.dispose);
        const live = alive[op.target % Math.max(1, alive.length)];
        live?.dispose?.();
        if (live) live.dispose = null;
        return;
      }
      case 'listen': {
        const source = handles[op.target % handles.length] as unknown as {
          subscribe: (fn: (value: number) => void) => () => void;
        };
        const read = pick(signals, op.reads);
        offs.push(
          source.subscribe(() => {
            if (read !== undefined) handles[read]();
          })
        );
        return;
      }
      case 'arm':
      case 'disarm': {
        const live = lives[op.target % Math.max(1, lives.length)];
        if (live) live.armed = op.kind === 'arm';
        return;
      }
    }
  };

  try {
    for (const watcher of program.watchers) {
      try {
        watch(watcher);
      } catch (error) {
        if (overflowed(error)) runaway ??= opIndex;
        else if (!(error instanceof Runaway) && !(error instanceof Planned)) {
          throw error;
        }
      }
      if (runaway !== null) break;
    }
    if (runaway === null) settle();

    if (runaway === null) {
      for (const [index, op] of program.ops.entries()) {
        opIndex = index;
        runsThisOp = 0;
        cleanupThrew = false;
        for (const live of lives) {
          live.runs = 0;
          live.childRuns = 0;
          live.threw = false;
        }
        let threw = false;
        try {
          apply(op);
        } catch (error) {
          if (overflowed(error)) runaway ??= index;
          else if (!(error instanceof Planned) && !(error instanceof Runaway)) {
            throw error;
          }
          threw = true;
        }
        if (runaway !== null) break;
        if ((cleanupThrew || lives.some(live => live.threw)) && !threw) {
          lost.push(index);
        }
        if (op.kind === 'set' || op.kind === 'batch') {
          for (const live of lives) {
            if (live.runs > 1) reruns.push({ op: index, runs: live.runs });
            if (live.childRuns > 1) {
              reruns.push({ op: index, runs: live.childRuns });
            }
          }
        }
        settle();
        if (audit) {
          assertInvariants({ signals: handles, effects });
        }
      }
    }
  } finally {
    for (const live of lives) {
      live.armed = false;
      live.dispose?.();
    }
    for (const off of offs) off();
  }

  return { runaway, glitches, reruns, lost, unsettled, stale };
}

function nestsEffects(program: Program): boolean {
  return [
    ...program.watchers,
    ...program.ops.flatMap(op => (op.kind === 'watch' ? [op.watcher] : [])),
  ].some(watcher => watcher.nested);
}

function feedsBack(program: Program): boolean {
  const signals = program.nodes.flatMap((node, at) =>
    node.kind === 'signal' ? [at] : []
  );
  const watchers = [
    ...program.watchers,
    ...program.ops.flatMap(op => (op.kind === 'watch' ? [op.watcher] : [])),
  ];
  const size = program.nodes.length;
  const edges = (at: number): number[] => {
    if (at >= size) {
      const { write } = watchers[at - size];
      return write ? [signals[write.target % signals.length]] : [];
    }
    return [
      ...program.nodes.flatMap((node, reader) =>
        node.kind === 'computed' &&
        [...node.reads, ...node.alternate, node.gate].includes(at)
          ? [reader]
          : []
      ),
      ...watchers.flatMap((watcher, reader) =>
        watcher.reads.includes(at) ? [size + reader] : []
      ),
    ];
  };
  const state = new Map<number, 'open' | 'done'>();
  const cycles = (at: number): boolean => {
    if (state.get(at) === 'done') return false;
    if (state.get(at) === 'open') return true;
    state.set(at, 'open');
    if (edges(at).some(cycles)) return true;
    state.set(at, 'done');
    return false;
  };
  return (
    program.nodes.some((_, at) => cycles(at)) ||
    watchers.some((_, at) => cycles(size + at))
  );
}

const index = fc.nat({ max: 15 });
const value = fc.nat({ max: 3 });

const nodes = (writes: boolean): fc.Arbitrary<Node[]> =>
  fc
    .array(
      fc.oneof(
        fc.record({ kind: fc.constant('signal' as const), initial: value }),
        fc.record({
          kind: fc.constant('computed' as const),
          reads: fc.array(index, { minLength: 1, maxLength: 3 }),
          alternate: fc.array(index, { maxLength: 2 }),
          gate: fc.option(index, { nil: null }),
          offset: value,
          throwOnce: fc.nat({ max: 5 }).map(roll => roll === 0),
        })
      ),
      { minLength: 1, maxLength: 10 }
    )
    .map(drafts => {
      const built: Node[] = [{ kind: 'signal', initial: 0 }];
      for (const draft of drafts) {
        if (draft.kind === 'signal') {
          built.push(draft);
          continue;
        }
        const earlier = (read: number) => read % built.length;
        built.push({
          ...draft,
          reads: draft.reads.map(earlier),
          alternate: draft.alternate.map(earlier),
          gate: draft.gate === null ? null : earlier(draft.gate),
        });
      }
      return built;
    });

const watcher = (writes: boolean, size: number): fc.Arbitrary<Watcher> =>
  fc.record({
    reads: fc.array(fc.nat({ max: size - 1 }), { minLength: 1, maxLength: 4 }),
    nested: fc.nat({ max: 3 }).map(roll => roll === 0),
    write: writes
      ? fc.option(
          fc.record({ target: index, delta: value, batched: fc.boolean() }),
          { nil: null, freq: 2 }
        )
      : fc.constant(null),
  });

const write: fc.Arbitrary<Write> = fc.record({ target: index, value });

const programs = (writes: boolean, faults: boolean): fc.Arbitrary<Program> =>
  nodes(writes).chain(built => {
    const watcherOf = watcher(writes, built.length);
    const ops: fc.Arbitrary<Op>[] = [
      fc.record({ kind: fc.constant('set' as const), target: index, value }),
      fc.record({
        kind: fc.constant('batch' as const),
        writes: fc.array(write, { minLength: 1, maxLength: 4 }),
        nested: fc.boolean(),
      }),
      fc.record({ kind: fc.constant('watch' as const), watcher: watcherOf }),
      fc.record({ kind: fc.constant('dispose' as const), target: index }),
      fc.record({
        kind: fc.constant('listen' as const),
        target: index,
        reads: index,
      }),
    ];
    if (faults) {
      ops.push(
        fc.record({ kind: fc.constant('arm' as const), target: index }),
        fc.record({ kind: fc.constant('disarm' as const), target: index })
      );
    }
    return fc.record({
      nodes: fc.constant(built),
      watchers: fc.array(watcherOf, { minLength: 1, maxLength: 4 }),
      ops: fc.array(fc.oneof(...ops), { maxLength: 20 }),
    });
  });

const env = (name: string): number | undefined => {
  const raw = process.env[name];
  if (raw === undefined || raw === '') return undefined;
  const parsed = Number(raw);
  if (!Number.isInteger(parsed)) {
    throw new Error(`${name} must be an integer, got "${raw}"`);
  }
  return parsed;
};

const numRuns = env('FC_NUM_RUNS') ?? 500;
if (numRuns < 1) {
  throw new Error(`FC_NUM_RUNS must be at least 1, got ${numRuns}`);
}

const parameters = <T>(): fc.Parameters<[T]> => ({
  seed: env('FC_SEED') ?? 20261010,
  numRuns,
  path: process.env.FC_PATH || undefined,
});

const TIMEOUT = 120_000;

describe('the signal core against the frozen reference', () => {
  it(
    'terminates, like the reference, wherever no write feeds back into its writer, and loses no error',
    () => {
      fc.assert(
        fc.property(programs(true, true), program => {
          const now = play(current, program, true);
          const before = play(reference, program, false);
          if (!feedsBack(program)) {
            expect(now.runaway).toBeNull();
            // With nested watchers the reference alone can exceed DEPTH_CAP
            // (seed 1, 10,000 runs: 17 programs, every one nested).
            if (!nestsEffects(program)) expect(before.runaway).toBeNull();
          }
          expect(now.lost).toEqual([]);
        }),
        parameters()
      );
    },
    TIMEOUT
  );

  it(
    'shows no reader a derived value computed from a stale source',
    () => {
      fc.assert(
        fc.property(programs(true, true), program => {
          const { runaway, glitches } = play(current, program, false, false);
          if (runaway === null) expect(glitches).toEqual([]);
        }),
        parameters()
      );
    },
    TIMEOUT
  );

  it(
    'leaves every computed and effect holding the values it would read now',
    () => {
      fc.assert(
        fc.property(programs(true, false), program => {
          const { runaway, unsettled, stale } = play(
            current,
            program,
            false,
            false
          );
          if (runaway === null) {
            expect(stale).toEqual([]);
            expect(unsettled).toEqual([]);
          }
        }),
        parameters()
      );
    },
    TIMEOUT
  );

  it(
    'runs an effect once per write when no effect writes back',
    () => {
      fc.assert(
        fc.property(programs(false, false), program => {
          expect(play(current, program, false, false).reruns).toEqual([]);
        }),
        parameters()
      );
    },
    TIMEOUT
  );

  it(
    'has an oracle that catches the reference glitching',
    () => {
      const result = fc.check(
        fc.property(programs(false, false), program => {
          const { glitches, reruns } = play(reference, program, false);
          return glitches.length === 0 && reruns.length === 0;
        }),
        parameters()
      );
      expect(result.failed).toBe(true);
    },
    TIMEOUT
  );
});
