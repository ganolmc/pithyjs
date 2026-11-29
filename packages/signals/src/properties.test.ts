import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import {
  batch,
  computed,
  createRoot,
  effect,
  onCleanup,
  signal,
  untrack,
} from './signal';
import { Signal } from './types';
import {
  assertInvariants,
  cleanupStack,
  cleanupStackSize,
  isDisposed,
  isSubscribed,
} from './testing';

class Planned extends Error {}

type Fault =
  | 'throw'
  | 'throwingCleanup'
  | 'disposeSelf'
  | 'disposeSelfThenThrow'
  | 'disposeOther';

type InitialFault = Extract<Fault, 'throw' | 'throwingCleanup'> | null;

interface Body {
  readonly reads: readonly number[];
  readonly alternate: readonly number[];
  readonly switch: number | null;
  readonly untracked: readonly number[];
  readonly write: number | null;
  readonly offset: number;
  readonly cleanup: boolean;
  readonly children: number;
  readonly computedChild: boolean;
  readonly nestFirst: boolean;
  readonly strikeFirst: boolean;
}

type Creation =
  | { readonly kind: 'signal'; readonly initial: number }
  | {
      readonly kind: 'effect';
      readonly body: Body;
      readonly fault: InitialFault;
    }
  | { readonly kind: 'computed'; readonly reads: readonly number[] }
  | { readonly kind: 'root'; readonly children: readonly Creation[] };

type Op =
  | Creation
  | { readonly kind: 'set'; readonly target: number; readonly value: number }
  | { readonly kind: 'rerun'; readonly target: number }
  | { readonly kind: 'dispose'; readonly target: number }
  | { readonly kind: 'disposeRoot'; readonly target: number }
  | {
      readonly kind: 'arm';
      readonly target: number;
      readonly fault: Fault;
      readonly victim: number;
    }
  | { readonly kind: 'disarm'; readonly target: number }
  | {
      readonly kind: 'batch';
      readonly escape: boolean;
      readonly ops: readonly Op[];
    };

interface Root {
  readonly dispose: () => void;
  readonly actors: Actor[];
  disposed: boolean;
}

interface Source {
  readonly read: () => number;
  readonly write?: (value: number) => void;
  readonly reads?: readonly number[];
  readonly root?: Root;
}

interface Actor {
  dispose: (() => void) | null;
  fault: Fault | null;
  victim: number;
  woken: number;
  seen: readonly (readonly [number, number])[] | null;
  readonly tick: Signal<number>;
  readonly bound: number;
}

interface Watch {
  readonly read: () => number;
  readonly audience: readonly {
    readonly actor: Actor;
    readonly dispose: () => void;
    readonly woken: number;
  }[];
}

function pick<T>(list: readonly T[], index: number): T | undefined {
  return list.length > 0 ? list[index % list.length] : undefined;
}

class World {
  private readonly sources: Source[] = [];
  private readonly ticks: Signal<number>[] = [];
  private readonly actors: Actor[] = [];
  private readonly nested: (() => void)[] = [];
  private readonly roots: Root[] = [];
  private readonly thrown: Planned[] = [];
  private readonly handled: Set<Planned> = new Set();
  private readonly watches: Watch[] = [];
  private batching = 0;
  private early = 0;
  private stranded = 0;

  constructor() {
    for (let initial = 0; initial < 3; initial += 1) {
      this.create({ kind: 'signal', initial }, null);
    }
  }

  run(op: Op): void {
    this.step(op);
    this.check();
  }

  teardown(): void {
    for (const actor of this.actors) actor.fault = null;
    const disposers = [
      ...this.roots.map(root => root.dispose),
      ...this.nested,
      ...this.actors.map(actor => actor.dispose),
    ];
    for (const dispose of disposers) dispose?.();
  }

  private fail(label: string): never {
    const error = new Planned(`${label} #${this.thrown.length}`);
    this.thrown.push(error);
    throw error;
  }

  private live(): Actor[] {
    return this.actors.filter(
      actor => actor.dispose !== null && !isDisposed(actor.dispose)
    );
  }

  private step(op: Op): void {
    const mark = this.thrown.length;
    const unhandled = () =>
      this.thrown.slice(mark).filter(error => !this.handled.has(error));

    try {
      this.apply(op);
    } catch (error) {
      if (!(error instanceof Planned)) throw error;
      const pending = unhandled();
      expect(error).toBe(pending[0]);
      for (const settled of pending) this.handled.add(settled);
      return;
    }
    expect(unhandled()).toEqual([]);
  }

  private check(): void {
    const held = this.actors.flatMap(actor =>
      actor.dispose ? [{ actor, dispose: actor.dispose }] : []
    );

    assertInvariants({
      signals: [...this.sources.map(source => source.read), ...this.ticks],
      effects: [...held.map(entry => entry.dispose), ...this.nested],
    });

    for (const { actor, dispose } of held) {
      expect(cleanupStackSize(dispose)).toBeLessThanOrEqual(
        isDisposed(dispose) ? 0 : actor.bound
      );
    }

    for (const root of this.roots) {
      if (!root.disposed) continue;
      for (const actor of root.actors) {
        if (actor.dispose) expect(isDisposed(actor.dispose)).toBe(true);
      }
    }

    expect(this.early).toBe(0);
    expect(this.stranded).toBe(0);

    const current = (index: number) => untrack(this.sources[index].read);
    for (const source of this.sources) {
      if (!source.reads || source.root?.disposed) continue;
      expect(untrack(source.read)).toBe(
        source.reads.reduce((sum, index) => sum + current(index), 0)
      );
    }
    for (const actor of this.live()) {
      for (const [index, value] of actor.seen ?? []) {
        expect(current(index)).toBe(value);
      }
    }
  }

  private notify(read: () => number, next: number): Watch | null {
    if (untrack(read) === next) return null;
    const watch: Watch = {
      read,
      audience: this.live().flatMap(actor =>
        actor.dispose && isSubscribed(read, actor.dispose)
          ? [{ actor, dispose: actor.dispose, woken: actor.woken }]
          : []
      ),
    };
    if (this.batching > 0) {
      this.watches.push(watch);
      return null;
    }
    return watch;
  }

  private settle({ read, audience }: Watch): void {
    for (const { actor, dispose, woken } of audience) {
      if (isDisposed(dispose) || !isSubscribed(read, dispose)) continue;
      if (actor.woken === woken) this.stranded += 1;
    }
  }

  private resolve(indices: readonly number[]): number[] {
    return [...new Set(indices.map(index => index % this.sources.length))];
  }

  private apply(op: Op): void {
    switch (op.kind) {
      case 'signal':
      case 'effect':
      case 'computed':
      case 'root':
        this.create(op, null);
        return;
      case 'set': {
        const source = pick(
          this.sources.filter(candidate => candidate.write),
          op.target
        );
        if (!source) return;
        const watch = this.notify(source.read, op.value);
        try {
          source.write?.(op.value);
        } finally {
          if (watch) this.settle(watch);
        }
        return;
      }
      case 'rerun': {
        const tick = pick(this.live(), op.target)?.tick;
        if (!tick) return;
        const watch = this.notify(tick, untrack(tick) + 1);
        try {
          tick.set(count => count + 1);
        } finally {
          if (watch) this.settle(watch);
        }
        return;
      }
      case 'dispose':
        pick(this.live(), op.target)?.dispose?.();
        return;
      case 'disposeRoot': {
        const root = pick(
          this.roots.filter(candidate => !candidate.disposed),
          op.target
        );
        if (root) {
          root.disposed = true;
          root.dispose();
        }
        return;
      }
      case 'arm': {
        const actor = pick(this.live(), op.target);
        if (actor) {
          actor.fault = op.fault;
          actor.victim = op.victim;
        }
        return;
      }
      case 'disarm': {
        const actor = pick(this.live(), op.target);
        if (actor) actor.fault = null;
        return;
      }
      case 'batch':
        try {
          batch(() => {
            this.batching += 1;
            try {
              for (const inner of op.ops) {
                if (op.escape) this.apply(inner);
                else this.step(inner);
              }
            } finally {
              this.batching -= 1;
            }
          });
        } finally {
          if (this.batching === 0) {
            for (const watch of this.watches.splice(0)) this.settle(watch);
          }
        }
        return;
    }
  }

  private create(creation: Creation, root: Root | null): void {
    switch (creation.kind) {
      case 'signal': {
        const source = signal(creation.initial);
        this.sources.push({ read: source, write: value => source.set(value) });
        return;
      }
      case 'computed': {
        const reads = this.resolve(creation.reads);
        const derived = computed(() =>
          reads.reduce((sum, index) => sum + this.sources[index].read(), 0)
        );
        this.sources.push({ read: derived, reads, root: root ?? undefined });
        return;
      }
      case 'root':
        createRoot(dispose => {
          const owned: Root = { dispose, actors: [], disposed: false };
          this.roots.push(owned);
          try {
            for (const child of creation.children) this.create(child, owned);
          } catch (error) {
            owned.disposed = true;
            throw error;
          }
        });
        return;
      case 'effect':
        this.createEffect(creation.body, creation.fault, root);
        return;
    }
  }

  private createEffect(
    body: Body,
    fault: InitialFault,
    root: Root | null
  ): void {
    const reads = this.resolve(body.reads);
    const alternate = this.resolve(body.alternate);
    const [toggle] =
      body.switch === null ? [undefined] : this.resolve([body.switch]);
    const untracked = this.resolve(body.untracked);
    const highest = Math.max(-1, ...reads, ...alternate, toggle ?? -1);
    const writable = this.sources.flatMap((source, index) =>
      index > highest && source.write ? [index] : []
    );
    const target = body.write === null ? undefined : pick(writable, body.write);

    const tick = signal(0);
    this.ticks.push(tick);
    const actor: Actor = {
      dispose: null,
      fault,
      victim: 0,
      woken: 0,
      seen: null,
      tick,
      bound:
        body.children + (body.computedChild ? 1 : 0) + (body.cleanup ? 1 : 0),
    };
    this.actors.push(actor);
    root?.actors.push(actor);

    const nest = () => {
      for (let child = 0; child < body.children; child += 1) {
        this.nested.push(
          effect(() => {
            if (reads.length > 0) this.sources[reads[0]].read();
            onCleanup(() => {
              if (actor.fault === 'throwingCleanup') {
                actor.woken += 1;
                actor.seen = null;
                this.fail('nested cleanup');
              }
            });
          })
        );
      }
      if (body.computedChild) {
        computed(() =>
          reads.length > 0 ? this.sources[reads[0]].read() : 0
        )();
      }
    };

    const strike = () => {
      switch (actor.fault) {
        case 'throw':
          this.fail('body');
          break;
        case 'disposeSelf':
          actor.dispose?.();
          for (const index of reads) this.sources[index].read();
          onCleanup(() => {});
          break;
        case 'disposeSelfThenThrow':
          actor.dispose?.();
          this.fail('body after self-dispose');
          break;
        case 'disposeOther':
          pick(
            this.live().filter(candidate => candidate !== actor),
            actor.victim
          )?.dispose?.();
          break;
      }
    };

    const run = () => {
      actor.woken += 1;
      actor.seen = null;
      if (this.batching > 0) this.early += 1;
      tick();
      if (body.nestFirst) nest();
      if (body.strikeFirst) strike();
      const seen: [number, number][] = [];
      const track = (index: number) => {
        const value = this.sources[index].read();
        seen.push([index, value]);
        return value;
      };
      const flipped = toggle !== undefined && track(toggle) % 2 === 1;
      let sum = body.offset;
      for (const index of flipped ? alternate : reads) sum += track(index);
      for (const index of untracked) sum += untrack(this.sources[index].read);
      actor.seen = seen;
      if (!body.nestFirst) nest();
      if (body.cleanup) {
        onCleanup(() => {
          if (actor.fault === 'throwingCleanup') {
            actor.woken += 1;
            actor.seen = null;
            this.fail('cleanup');
          }
        });
      }
      if (!body.strikeFirst) strike();

      if (target === undefined) return;
      const written = this.sources[target];
      const watch = this.notify(written.read, sum);
      try {
        written.write?.(sum);
      } finally {
        if (watch) this.settle(watch);
      }
    };

    const before = root ? cleanupStackSize(root.dispose) : 0;
    try {
      actor.dispose = effect(run);
    } catch (error) {
      if (root) {
        actor.dispose = cleanupStack(root.dispose)[before];
        expect(actor.dispose).toBeDefined();
      }
      throw error;
    }
  }
}

const index = fc.nat({ max: 15 });
const indices = fc.array(index, { maxLength: 3 });
const rarely = <T>(value: T) =>
  fc.nat({ max: 7 }).map(roll => (roll === 0 ? value : null));

const body: fc.Arbitrary<Body> = fc.record({
  reads: indices,
  alternate: indices,
  switch: fc.option(index, { nil: null }),
  untracked: fc.array(index, { maxLength: 1 }),
  write: fc.option(index, { nil: null }),
  offset: fc.nat({ max: 3 }),
  cleanup: fc.boolean(),
  children: fc.nat({ max: 2 }),
  computedChild: fc.boolean(),
  nestFirst: fc.boolean(),
  strikeFirst: fc.boolean(),
});

const initialFault: fc.Arbitrary<InitialFault> = fc.oneof(
  rarely<InitialFault>('throw'),
  rarely<InitialFault>('throwingCleanup')
);

const fault: fc.Arbitrary<Fault> = fc.constantFrom(
  'throw',
  'throwingCleanup',
  'disposeSelf',
  'disposeSelfThenThrow',
  'disposeOther'
);

const effectCreation: fc.Arbitrary<Creation> = fc.record({
  kind: fc.constant('effect'),
  body,
  fault: initialFault,
});

const { op } = fc.letrec<{ creation: Creation; op: Op }>(tie => ({
  creation: fc.oneof(
    { depthSize: 'small' },
    fc.record({ kind: fc.constant('signal'), initial: fc.nat({ max: 3 }) }),
    effectCreation,
    fc.record({ kind: fc.constant('computed'), reads: indices }),
    fc.record({
      kind: fc.constant('root'),
      children: fc.array(tie('creation'), { maxLength: 3 }),
    })
  ),
  op: fc.oneof(
    { depthSize: 'small' },
    { arbitrary: tie('creation'), weight: 4 },
    {
      arbitrary: fc.record({
        kind: fc.constant('set'),
        target: index,
        value: fc.nat({ max: 3 }),
      }),
      weight: 4,
    },
    {
      arbitrary: fc.record({ kind: fc.constant('rerun'), target: index }),
      weight: 2,
    },
    {
      arbitrary: fc.record({ kind: fc.constant('dispose'), target: index }),
      weight: 2,
    },
    {
      arbitrary: fc.record({ kind: fc.constant('disposeRoot'), target: index }),
      weight: 1,
    },
    {
      arbitrary: fc.record({
        kind: fc.constant('arm'),
        target: index,
        fault,
        victim: index,
      }),
      weight: 2,
    },
    {
      arbitrary: fc.record({ kind: fc.constant('disarm'), target: index }),
      weight: 1,
    },
    {
      arbitrary: fc.record({
        kind: fc.constant('batch'),
        escape: fc.boolean(),
        ops: fc.array(tie('op'), { maxLength: 4 }),
      }),
      weight: 1,
    }
  ),
}));

const program: fc.Arbitrary<readonly Op[]> = fc
  .tuple(
    fc.array(
      fc.record({
        kind: fc.constant('effect'),
        body,
        fault: fc.constant(null),
      }),
      { minLength: 1, maxLength: 3 }
    ),
    fc.array(op, { maxLength: 40, size: 'max' })
  )
  .map(([opening, rest]) => [...opening, ...rest]);

const env = (name: string): number | undefined => {
  const raw = process.env[name];
  if (raw === undefined || raw === '') return undefined;
  const value = Number(raw);
  if (!Number.isInteger(value)) {
    throw new Error(`${name} must be an integer, got "${raw}"`);
  }
  return value;
};

const numRuns = env('FC_NUM_RUNS') ?? 1000;
if (numRuns < 1) {
  throw new Error(`FC_NUM_RUNS must be at least 1, got ${numRuns}`);
}

const parameters: fc.Parameters<[readonly Op[]]> = {
  seed: env('FC_SEED') ?? 20260930,
  numRuns,
  path: process.env.FC_PATH || undefined,
};

describe('generated operation sequences', () => {
  it(
    'keep the graph consistent and lose no error',
    () => {
      fc.assert(
        fc.property(program, ops => {
          const world = new World();
          try {
            for (const step of ops) world.run(step);
          } finally {
            world.teardown();
          }
        }),
        parameters
      );
    },
    Math.max(120_000, numRuns * 10)
  );
});
