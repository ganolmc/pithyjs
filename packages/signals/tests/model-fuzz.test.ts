import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import * as current from '../src/signal';
import * as reference from './reference/signal';
import { assertInvariants } from '../src/testing';

type Implementation = Pick<
  typeof current,
  'signal' | 'effect' | 'batch' | 'untrack' | 'createRoot'
> & {
  computed: <T>(compute: () => T) => () => T;
};

type Node =
  | { readonly kind: 'signal'; readonly initial: number }
  | {
      readonly kind: 'computed';
      readonly reads: readonly number[];
      readonly offset: number;
      readonly throwsAt: number | null;
      readonly selfRead: boolean;
      readonly gate: boolean;
    };

interface Watcher {
  readonly reads: readonly number[];
  readonly catches: boolean;
  readonly owns: number | null;
  readonly nested: boolean;
}

type Write = { readonly target: number; readonly value: number };

type Step =
  | ({ readonly kind: 'write' } & Write)
  | { readonly kind: 'read'; readonly target: number }
  | { readonly kind: 'nest'; readonly writes: readonly Write[] };

type Op =
  | ({ readonly kind: 'set'; readonly quiet: boolean } & Write)
  | { readonly kind: 'batch'; readonly steps: readonly Step[] }
  | { readonly kind: 'watch'; readonly watcher: Watcher }
  | { readonly kind: 'listen'; readonly target: number }
  | { readonly kind: 'dispose'; readonly target: number }
  | { readonly kind: 'arm'; readonly target: number }
  | { readonly kind: 'disarm'; readonly target: number };

interface Program {
  readonly nodes: readonly Node[];
  readonly watchers: readonly Watcher[];
  readonly ops: readonly Op[];
}

class Planned extends Error {}

interface Live {
  readonly watcher: Watcher;
  dispose: () => void;
  disposed: boolean;
  armed: boolean;
  runs: number;
  childRuns: number;
  seen: readonly number[];
  childSeen: readonly number[];
}

interface Listener {
  readonly target: number;
  heard: number | null;
  calls: number;
}

type Violation = string;

type Computed = Node & { kind: 'computed' };

const raw = (node: Computed, read: (at: number) => number): number => {
  const sum = node.reads.reduce((total, at) => total + read(at), node.offset);
  return node.gate ? Number(sum >= 4) : sum;
};

const created = new WeakMap<Computed, number>();

// Never on the creation value: a memo the model took from a compute that was
// not allowed to throw would hold a value the port may legitimately recompute
// and throw on.
const throwsOn = (node: Computed, value: number) =>
  node.throwsAt !== null &&
  value % 8 === node.throwsAt &&
  value !== created.get(node);

const sameInputs = (a: readonly string[], b: readonly string[]) =>
  a.length === b.length && a.every((value, at) => value === b[at]);

function play(
  api: Implementation,
  program: Program,
  audit = true
): Violation[] {
  const violations: Violation[] = [];
  const handles: (() => number)[] = [];
  const writers: ((value: number) => void)[] = [];
  const signals: number[] = [];
  const modelled: number[] = [];
  const inputs: string[][] = [];
  const versions: number[] = [];
  const token = (read: number): string =>
    `${modelled[read]}#${versions[read] ?? 0}`;
  const lives: Live[] = [];
  const listeners: Listener[] = [];
  const disposers: (() => void)[] = [];
  const effects: (() => void)[] = [];
  const dirtied = new Set<number>();
  // A computed a batch body recomputed to a new value marks its effects dirty,
  // so they run at the flush even if a later write in the body restores it.
  const bodyChanged = new Set<number>();
  let opIndex = -1;

  const pick = (list: readonly number[], at: number): number | undefined =>
    list.length > 0 ? list[at % list.length] : undefined;

  const fail = (message: string) =>
    violations.push(`op ${opIndex}: ${message}`);

  const computedAt = (at: number): Computed | null => {
    const node = program.nodes[at];
    return node.kind === 'computed' ? node : null;
  };

  const neverThrows = (at: number): boolean => {
    const node = computedAt(at);
    return !node || (node.throwsAt === null && node.reads.every(neverThrows));
  };

  program.nodes.forEach((node, at) => {
    if (node.kind === 'signal') {
      const source = api.signal(node.initial);
      handles[at] = source;
      writers[at] = value => source.set(value);
      signals.push(at);
      modelled[at] = node.initial;
      return;
    }
    inputs[at] = node.reads.map(token);
    modelled[at] = raw(node, read => modelled[read]);
    created.set(node, modelled[at]);
    handles[at] = api.computed(() => {
      const self = node.selfRead && handles[at] ? api.untrack(handles[at]) : 0;
      const value = raw(node, read => handles[read]()) + self * 0;
      if (throwsOn(node, value)) throw new Planned('compute');
      return value;
    });
  });

  const observed = (): Set<number> => {
    const roots: number[] = [];
    for (const live of lives) {
      if (live.disposed) continue;
      roots.push(...live.watcher.reads);
      const owned = live.watcher.owns;
      if (owned !== null) roots.push(...(computedAt(owned)?.reads ?? []));
    }
    for (const listener of listeners) roots.push(listener.target);
    const reached = new Set<number>();
    const visit = (at: number): void => {
      if (reached.has(at)) return;
      reached.add(at);
      computedAt(at)?.reads.forEach(visit);
    };
    roots.forEach(visit);
    return reached;
  };

  const leave = (before: ReadonlySet<number>): void => {
    const after = observed();
    for (const at of before) {
      const node = computedAt(at);
      if (node && !after.has(at)) {
        inputs[at] = node.reads.map(token);
      }
    }
  };

  const pull = (at: number): number => {
    const node = computedAt(at);
    if (!node) return modelled[at];
    const now = node.reads.map(pull);
    const seen = node.reads.map(token);
    if (sameInputs(seen, inputs[at])) return modelled[at];
    const next = raw(node, read => now[node.reads.indexOf(read)]);
    if (throwsOn(node, next)) throw new Planned('compute');
    inputs[at] = seen;
    modelled[at] = next;
    return next;
  };

  const attach = (before: ReadonlySet<number>): boolean => {
    const after = observed();
    let threw = false;
    program.nodes.forEach((node, at) => {
      if (node.kind !== 'computed' || before.has(at) || !after.has(at)) return;
      const now = node.reads.map(read => modelled[read]);
      const seen = node.reads.map(token);
      if (sameInputs(seen, inputs[at])) return;
      const next = raw(node, read => now[node.reads.indexOf(read)]);
      inputs[at] = seen;
      if (throwsOn(node, next)) threw = true;
      else modelled[at] = next;
    });
    return threw;
  };

  const clone = (owner: number): (() => number) => {
    const node = computedAt(owner);
    if (!node) return handles[owner];
    return api.computed(() => raw(node, read => handles[read]()));
  };

  const readAll = (reads: readonly number[], catches: boolean): number[] =>
    reads.map(at => {
      if (!catches) return handles[at]();
      try {
        return handles[at]();
      } catch {
        fail(`reading node ${at} threw into its reader`);
        return NaN;
      }
    });

  const watch = (watcher: Watcher): void => {
    const before = observed();
    const live: Live = {
      watcher,
      dispose: () => {},
      disposed: false,
      armed: false,
      runs: 0,
      childRuns: 0,
      seen: [],
      childSeen: [],
    };
    lives.push(live);
    const modelThrew = attach(before);
    let threw = false;
    try {
      api.createRoot(disposeRoot => {
        live.dispose = disposeRoot;
        const handle = api.effect(() => {
          live.runs += 1;
          const seen = readAll(watcher.reads, watcher.catches);
          if (watcher.owns !== null) seen.push(clone(watcher.owns)());
          live.seen = seen;
          if (watcher.nested) {
            effects.push(
              api.effect(() => {
                live.childRuns += 1;
                live.childSeen = readAll(watcher.reads, watcher.catches);
              })
            );
          }
          if (live.armed) throw new Planned('effect');
        });
        effects.push(handle);
      });
    } catch (error) {
      if (!(error instanceof Planned)) throw error;
      threw = true;
    }
    if (threw !== modelThrew) {
      fail(`creating an effect threw=${threw}, model expected ${modelThrew}`);
    }
    if (threw) {
      const was = observed();
      live.disposed = true;
      leave(was);
      return;
    }
    disposers.push(live.dispose);
  };

  const listen = (target: number): void => {
    const before = observed();
    if (computedAt(target)) {
      try {
        pull(target);
      } catch (error) {
        if (error instanceof Planned) return;
        throw error;
      }
    }
    const listener: Listener = { target, heard: null, calls: 0 };
    const subscribe = (
      handles[target] as unknown as {
        subscribe: (fn: (value: number) => void) => () => void;
      }
    ).subscribe;
    const off = subscribe(value => {
      listener.calls += 1;
      listener.heard = value;
    });
    listener.calls = 0;
    listeners.push(listener);
    disposers.push(off);
    attach(before);
  };

  const moved = (at: number, before: readonly number[]): boolean =>
    program.nodes[at].kind === 'signal'
      ? dirtied.has(at)
      : modelled[at] !== before[at];

  const write = (target: number, next: number): void => {
    if (modelled[target] !== next) {
      dirtied.add(target);
      versions[target] = (versions[target] ?? 0) + 1;
    }
    modelled[target] = next;
    writers[target](next);
  };

  const advance = (before: readonly number[]): boolean => {
    let threw = false;
    const live = observed();
    program.nodes.forEach((node, at) => {
      if (node.kind !== 'computed' || !live.has(at)) return;
      if (!node.reads.some(read => moved(read, before))) return;
      const next = raw(node, read => modelled[read]);
      inputs[at] = node.reads.map(token);
      if (throwsOn(node, next)) threw = true;
      else modelled[at] = next;
    });
    return threw;
  };

  const expected = (watcher: Watcher): number[] => {
    const values = watcher.reads.map(at => modelled[at]);
    if (watcher.owns !== null) {
      const node = computedAt(watcher.owns);
      values.push(
        node ? raw(node, read => modelled[read]) : modelled[watcher.owns]
      );
    }
    return values;
  };

  const wakes = (watcher: Watcher, before: readonly number[]): boolean => {
    if (
      watcher.reads.some(read => moved(read, before) || bodyChanged.has(read))
    )
      return true;
    if (watcher.owns === null) return false;
    const node = computedAt(watcher.owns);
    if (!node) return moved(watcher.owns, before);
    return (
      raw(node, read => modelled[read]) !== raw(node, read => before[read])
    );
  };

  const armedRun = (before: readonly number[]): boolean =>
    lives.some(
      live => live.armed && !live.disposed && wakes(live.watcher, before)
    );

  const check = (
    before: readonly number[],
    modelThrew: boolean,
    threw: boolean
  ) => {
    if (threw !== modelThrew) {
      fail(`threw=${threw}, model expected ${modelThrew}`);
    }
    for (const [index, live] of lives.entries()) {
      if (live.disposed) continue;
      const want = expected(live.watcher);
      if (want.some((value, at) => value !== live.seen[at])) {
        fail(`effect ${index} holds ${live.seen}, model ${want}`);
      }
      if (live.runs > 1) fail(`effect ${index} ran ${live.runs} times`);
      if (live.watcher.nested) {
        const childWant = live.watcher.reads.map(at => modelled[at]);
        if (childWant.some((value, at) => value !== live.childSeen[at])) {
          fail(`child of effect ${index} holds ${live.childSeen}`);
        }
        if (live.childRuns > 1) {
          fail(`child of effect ${index} ran ${live.childRuns} times`);
        }
      }
    }
    for (const listener of listeners) {
      const isComputed = computedAt(listener.target) !== null;
      if (isComputed && listener.calls > 1) {
        fail(`listener on ${listener.target} called ${listener.calls} times`);
      }
      if (
        moved(listener.target, before) &&
        listener.heard !== modelled[listener.target]
      ) {
        fail(`listener on ${listener.target} heard ${listener.heard}`);
      }
    }
    program.nodes.forEach((node, at) => {
      if (node.kind !== 'computed') return;
      let want: number | Planned;
      try {
        want = pull(at);
      } catch (error) {
        if (!(error instanceof Planned)) throw error;
        want = error;
      }
      let got: number | Planned;
      try {
        got = api.untrack(handles[at]);
      } catch (error) {
        if (!(error instanceof Planned)) throw error;
        got = error;
      }
      const shown = (value: number | Planned) =>
        value instanceof Planned ? 'a throw' : String(value);
      if (shown(got) !== shown(want)) {
        fail(`reading node ${at} gave ${shown(got)}, model ${shown(want)}`);
      }
    });
    if (audit) assertInvariants({ signals: handles, effects });
  };

  for (const watcher of program.watchers) watch(watcher);

  for (const [index, op] of program.ops.entries()) {
    opIndex = index;
    const before = [...modelled];
    dirtied.clear();
    bodyChanged.clear();
    for (const live of lives) {
      live.runs = 0;
      live.childRuns = 0;
    }
    for (const listener of listeners) listener.calls = 0;
    let threw = false;
    let modelThrew = false;
    try {
      switch (op.kind) {
        case 'set': {
          const target = pick(signals, op.target);
          if (target === undefined) break;
          if (modelled[target] !== op.value) {
            dirtied.add(target);
            versions[target] = (versions[target] ?? 0) + 1;
          }
          modelled[target] = op.value;
          modelThrew = advance(before) || armedRun(before);
          writers[target](op.value);
          break;
        }
        case 'batch': {
          const held = [...modelled];
          const settle = (at: number): number => {
            const node = computedAt(at);
            if (!node) return modelled[at];
            const value = raw(node, settle);
            if (value !== held[at]) {
              bodyChanged.add(at);
              held[at] = value;
            }
            return value;
          };
          const step = (entry: Step): void => {
            if (entry.kind === 'nest') {
              api.batch(() => {
                for (const inner of entry.writes) {
                  step({ kind: 'write', ...inner });
                }
              });
              return;
            }
            const target =
              entry.kind === 'write'
                ? pick(signals, entry.target)
                : entry.target % program.nodes.length;
            if (target === undefined) return;
            if (entry.kind === 'write') {
              write(target, entry.value);
            } else if (computedAt(target) && neverThrows(target)) {
              const now = (read: number): number => {
                const dep = computedAt(read);
                return dep ? raw(dep, now) : modelled[read];
              };
              const got = api.untrack(handles[target]);
              settle(target);
              if (got !== now(target)) {
                fail(
                  `in-batch read of ${target} = ${got}, written so far ${now(target)}`
                );
              }
            }
          };
          try {
            api.batch(() => op.steps.forEach(step));
          } finally {
            modelThrew = advance(before) || armedRun(before);
          }
          break;
        }
        case 'watch':
          watch(op.watcher);
          break;
        case 'listen':
          listen(op.target % program.nodes.length);
          break;
        case 'dispose': {
          const alive = lives.filter(live => !live.disposed);
          const live = alive[op.target % Math.max(1, alive.length)];
          if (live) {
            const was = observed();
            live.disposed = true;
            live.dispose();
            leave(was);
          }
          break;
        }
        case 'arm':
        case 'disarm': {
          const alive = lives.filter(live => !live.disposed);
          const live = alive[op.target % Math.max(1, alive.length)];
          if (live) live.armed = op.kind === 'arm';
          break;
        }
      }
    } catch (error) {
      if (!(error instanceof Planned)) {
        fail(
          `unexpected ${(error as Error).constructor.name}: ${(error as Error).message}`
        );
        break;
      }
      threw = true;
    }
    if ((op.kind === 'set' && !op.quiet) || op.kind === 'batch')
      check(before, modelThrew, threw);
    if (violations.length > 0) break;
  }

  for (const live of lives) live.armed = false;
  for (const dispose of disposers) dispose();
  return violations;
}

const index = fc.nat({ max: 15 });
const value = fc.nat({ max: 3 });

const nodes: fc.Arbitrary<Node[]> = fc
  .array(
    fc.oneof(
      fc.record({ kind: fc.constant('signal' as const), initial: value }),
      fc.record({
        kind: fc.constant('computed' as const),
        reads: fc.array(index, { minLength: 1, maxLength: 3 }),
        offset: value,
        throwsAt: fc.option(fc.nat({ max: 7 }), { nil: null, freq: 3 }),
        selfRead: fc.boolean(),
        gate: fc.boolean(),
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
      built.push({
        ...draft,
        reads: draft.reads.map(read => read % built.length),
      });
    }
    return built;
  });

const programs: fc.Arbitrary<Program> = nodes.chain(built => {
  const size = built.length;
  const computeds = built.flatMap((node, at) =>
    node.kind === 'computed' && node.throwsAt === null ? [at] : []
  );
  const watcher: fc.Arbitrary<Watcher> = fc.record({
    reads: fc.array(fc.nat({ max: size - 1 }), { minLength: 1, maxLength: 4 }),
    catches: fc.boolean(),
    owns:
      computeds.length > 0
        ? fc.option(fc.constantFrom(...computeds), { nil: null, freq: 3 })
        : fc.constant(null),
    nested: fc.nat({ max: 3 }).map(roll => roll === 0),
  });
  const write = fc.record({ target: index, value });
  const step: fc.Arbitrary<Step> = fc.oneof(
    {
      weight: 3,
      arbitrary: fc.record({
        kind: fc.constant('write' as const),
        target: index,
        value,
      }),
    },
    {
      weight: 2,
      arbitrary: fc.record({
        kind: fc.constant('read' as const),
        target: index,
      }),
    },
    {
      weight: 1,
      arbitrary: fc.record({
        kind: fc.constant('nest' as const),
        writes: fc.array(write, { minLength: 1, maxLength: 3 }),
      }),
    }
  );
  const op: fc.Arbitrary<Op> = fc.oneof(
    {
      weight: 4,
      arbitrary: fc.record({
        kind: fc.constant('set' as const),
        target: index,
        value,
        quiet: fc.nat({ max: 2 }).map(roll => roll === 0),
      }),
    },
    {
      weight: 2,
      arbitrary: fc.record({
        kind: fc.constant('batch' as const),
        steps: fc.array(step, { minLength: 1, maxLength: 5 }),
      }),
    },
    {
      weight: 1,
      arbitrary: fc.record({ kind: fc.constant('watch' as const), watcher }),
    },
    {
      weight: 1,
      arbitrary: fc.record({
        kind: fc.constant('listen' as const),
        target: index,
      }),
    },
    {
      weight: 1,
      arbitrary: fc.record({
        kind: fc.constant('dispose' as const),
        target: index,
      }),
    },
    {
      weight: 1,
      arbitrary: fc.record({
        kind: fc.constant('arm' as const),
        target: index,
      }),
    },
    {
      weight: 1,
      arbitrary: fc.record({
        kind: fc.constant('disarm' as const),
        target: index,
      }),
    }
  );
  return fc.record({
    nodes: fc.constant(built),
    watchers: fc.array(watcher, { minLength: 1, maxLength: 4 }),
    ops: fc.array(op, { maxLength: 20 }),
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
if (numRuns < 1)
  throw new Error(`FC_NUM_RUNS must be at least 1, got ${numRuns}`);

const parameters = {
  seed: env('FC_SEED') ?? 20261011,
  numRuns,
  path: process.env.FC_PATH || undefined,
};

function diamondFree(program: Program): boolean {
  const sources = (at: number): Set<number> => {
    const node = program.nodes[at];
    if (node.kind === 'signal') return new Set([at]);
    return new Set(node.reads.flatMap(read => [...sources(read)]));
  };
  const converges = (reads: readonly number[]): boolean => {
    const seen = new Map<number, number>();
    for (const read of new Set(reads)) {
      for (const source of sources(read)) {
        if (seen.has(source)) return true;
        seen.set(source, read);
      }
    }
    return false;
  };
  const watchers = [
    ...program.watchers,
    ...program.ops.flatMap(op => (op.kind === 'watch' ? [op.watcher] : [])),
  ];
  return (
    program.nodes.every(
      node => node.kind !== 'computed' || !converges(node.reads)
    ) &&
    watchers.every(
      watcher =>
        !converges(
          watcher.owns === null
            ? watcher.reads
            : [...watcher.reads, watcher.owns]
        )
    )
  );
}

function eagerSafe(program: Program): boolean {
  const watchers = [
    ...program.watchers,
    ...program.ops.flatMap(op => (op.kind === 'watch' ? [op.watcher] : [])),
  ];
  return (
    program.nodes.every(
      node => node.kind !== 'computed' || node.throwsAt === null
    ) && watchers.every(watcher => !watcher.nested)
  );
}

describe('the signal core against a model of a write', () => {
  it('reads a computed over a batch-written gate from the values written so far', () => {
    const program: Program = {
      nodes: [
        { kind: 'signal', initial: 1 },
        { kind: 'signal', initial: 0 },
        {
          kind: 'computed',
          reads: [0],
          offset: 0,
          throwsAt: null,
          selfRead: false,
          gate: true,
        },
        {
          kind: 'computed',
          reads: [2, 1],
          offset: 10,
          throwsAt: null,
          selfRead: false,
          gate: false,
        },
        {
          kind: 'computed',
          reads: [1, 1],
          offset: 0,
          throwsAt: null,
          selfRead: false,
          gate: false,
        },
        { kind: 'signal', initial: 0 },
      ],
      watchers: [{ reads: [5], catches: false, owns: null, nested: false }],
      ops: [
        { kind: 'set', target: 0, value: 2, quiet: true },
        {
          kind: 'batch',
          steps: [
            { kind: 'write', target: 0, value: 3 },
            { kind: 'write', target: 1, value: 3 },
            { kind: 'read', target: 3 },
            { kind: 'read', target: 4 },
          ],
        },
      ],
    };
    expect(play(current, program)).toEqual([]);
  });

  it('agrees with a model where a throwing computed keeps its last value', () => {
    fc.assert(
      fc.property(programs, program => {
        expect(play(current, program)).toEqual([]);
      }),
      parameters
    );
  }, 120_000);

  it('has a model the frozen reference satisfies wherever no reader can see two versions of a source', () => {
    fc.assert(
      fc.property(programs, program => {
        fc.pre(diamondFree(program));
        fc.pre(eagerSafe(program));
        fc.pre(
          program.ops.every(
            op =>
              op.kind !== 'batch' ||
              op.steps.reduce(
                (writes, step) =>
                  writes +
                  (step.kind === 'write'
                    ? 1
                    : step.kind === 'nest'
                      ? step.writes.length
                      : 0),
                0
              ) <= 1
          )
        );
        fc.pre(
          program.ops.every(
            op =>
              op.kind !== 'batch' ||
              op.steps.every(step => step.kind !== 'read')
          )
        );
        expect(play(reference, program, false)).toEqual([]);
      }),
      parameters
    );
  }, 120_000);

  it('has a model that catches the frozen reference glitching', () => {
    const result = fc.check(
      fc.property(programs, program => {
        fc.pre(eagerSafe(program));
        return play(reference, program, false).length === 0;
      }),
      parameters
    );
    expect(result.failed).toBe(true);
  }, 120_000);
});
