import { EffectFn } from '../../src/types';

interface Introspection {
  context: () => unknown;
  cleanupStack: (owner: object) => readonly EffectFn[] | null | undefined;
  dependencies: (
    effectFn: EffectFn
  ) => ReadonlySet<ReadonlySet<EffectFn>> | undefined;
  disposed: (effectFn: EffectFn) => boolean;
}

export const subscribersOf: WeakMap<
  object,
  ReadonlySet<EffectFn>
> = new WeakMap();

export const effectWrappers: WeakMap<EffectFn, EffectFn> = new WeakMap();

export const rootOwners: WeakMap<EffectFn, object> = new WeakMap();

export const disposerCalled: WeakSet<EffectFn> = new WeakSet();

export function installIntrospection(_source: Introspection): void {}
