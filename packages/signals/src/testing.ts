import { EffectFn } from './types';
import {
  disposerCalled,
  effectWrappers,
  introspection,
  nodesOf,
  rootOwners,
} from './internals';

export type SignalLike = () => unknown;

export interface ReactiveContext {
  readonly effect: number | null;
  readonly owner: number | null;
  readonly tracking: boolean;
  readonly suppression: number;
  readonly batching: boolean;
  readonly pending: number;
  readonly notifying: number;
  readonly flushing: number;
}

export interface InvariantSubjects {
  readonly signals?: readonly SignalLike[];
  readonly effects?: readonly EffectFn[];
}

const identities: WeakMap<object, number> = new WeakMap();
let nextIdentity = 1;

function identify(target: object | null): number | null {
  if (!target) return null;
  const existing = identities.get(target);
  if (existing !== undefined) return existing;
  identities.set(target, nextIdentity);
  return nextIdentity++;
}

function nodeFor(source: SignalLike): object {
  const node = nodesOf.get(source);
  if (!node) {
    throw new Error(
      '[PithyJS] Not a signal created under introspection. Signals are recorded only when `__PITHY_TEST__` is defined `true`, as `packages/signals/vitest.config.ts` does.'
    );
  }
  return node;
}

function subscribersFor(source: SignalLike): readonly object[] {
  return introspection().subscribers(nodeFor(source));
}

function wrapperFor(disposer: EffectFn): object {
  const wrapped = effectWrappers.get(disposer);
  if (!wrapped) {
    throw new Error(
      '[PithyJS] Not an effect disposer created under introspection. Effects are recorded only when `__PITHY_TEST__` is defined `true`, as `packages/signals/vitest.config.ts` does.'
    );
  }
  return wrapped;
}

function ownerFor(handle: EffectFn): object {
  const owner = effectWrappers.get(handle) ?? rootOwners.get(handle);
  if (!owner) {
    throw new Error(
      '[PithyJS] Not an effect disposer or root disposer created under introspection.'
    );
  }
  return owner;
}

export function subscriberCount(source: SignalLike): number {
  return subscribersFor(source).length;
}

export function linkCount(source: SignalLike): number {
  return introspection().links(nodeFor(source));
}

export function isSubscribed(source: SignalLike, disposer: EffectFn): boolean {
  return subscribersFor(source).includes(wrapperFor(disposer));
}

export function dependencyCount(disposer: EffectFn): number {
  return introspection().dependencies(wrapperFor(disposer)).length;
}

export function cleanupStackSize(handle: EffectFn): number {
  return cleanupStack(handle).length;
}

export function cleanupStack(handle: EffectFn): readonly EffectFn[] {
  return [...(introspection().cleanupStack(ownerFor(handle)) ?? [])];
}

export function isDisposed(disposer: EffectFn): boolean {
  return introspection().disposed(wrapperFor(disposer));
}

export function reactiveContext(): ReactiveContext {
  const reading = introspection().context();
  return {
    effect: identify(reading.effect),
    owner: identify(reading.owner),
    tracking: reading.tracking,
    suppression: reading.suppression,
    batching: reading.batching,
    pending: reading.pending,
    notifying: reading.notifying,
    flushing: reading.flushing,
  };
}

export function assertInvariants(subjects: InvariantSubjects = {}): void {
  const probe = introspection();
  const signals = subjects.signals ?? [];
  const effects = subjects.effects ?? [];
  const nodes = signals.map(nodeFor);
  const failures: string[] = [];

  effects.forEach((disposer, index) => {
    const wrapped = wrapperFor(disposer);
    const disposed = probe.disposed(wrapped);
    const dependencies = probe.dependencies(wrapped);

    nodes.forEach((node, signalIndex) => {
      const subscribed = probe.subscribers(node).includes(wrapped);

      if (disposed && subscribed) {
        failures.push(
          `I1: disposed effect ${index} is still a subscriber of signal ${signalIndex}`
        );
      }
      if (subscribed && !dependencies.includes(node)) {
        failures.push(
          `I2: effect ${index} subscribes to signal ${signalIndex} with no matching dependency entry`
        );
      }
    });

    for (const dependency of dependencies) {
      if (!probe.subscribers(dependency).includes(wrapped)) {
        failures.push(
          `I2: effect ${index} has a dependency entry whose subscriber set does not contain it`
        );
      }
    }

    if (disposed !== disposerCalled.has(wrapped)) {
      failures.push(
        disposed
          ? `I4: effect ${index} is marked disposed but its disposer never ran`
          : `I4: effect ${index} ran its disposer but is not marked disposed`
      );
    }
  });

  const context = probe.context();
  if (
    context.effect !== null ||
    context.owner !== null ||
    context.tracking ||
    context.suppression !== 0 ||
    context.batching ||
    context.pending !== 0 ||
    context.notifying !== 0 ||
    context.flushing !== 0
  ) {
    failures.push(
      `I5: reactive context did not return to rest — ${JSON.stringify({
        effect: identify(context.effect),
        owner: identify(context.owner),
        tracking: context.tracking,
        suppression: context.suppression,
        batching: context.batching,
        pending: context.pending,
        notifying: context.notifying,
        flushing: context.flushing,
      })}`
    );
  }

  if (failures.length > 0) {
    throw new Error(
      `[PithyJS] signal invariants violated:\n${failures.join('\n')}`
    );
  }
}
