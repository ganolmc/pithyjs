import { EffectFn } from './types';

declare global {
  const __PITHY_TEST__: boolean | undefined;
}

export interface ContextReading {
  effect: object | null;
  owner: object | null;
  tracking: boolean;
  suppression: number;
  batching: boolean;
  pending: number;
  notifying: number;
  flushing: number;
}

export interface Introspection {
  context: () => ContextReading;
  cleanupStack: (owner: object) => readonly EffectFn[] | null | undefined;
  subscribers: (node: object) => readonly object[];
  links: (node: object) => number;
  dependencies: (node: object) => readonly object[];
  disposed: (node: object) => boolean;
}

export const nodesOf: WeakMap<object, object> = new WeakMap();

export const effectWrappers: WeakMap<EffectFn, object> = new WeakMap();

export const rootOwners: WeakMap<EffectFn, object> = new WeakMap();

export const disposerCalled: WeakSet<object> = new WeakSet();

let installed: Introspection | null = null;

export function installIntrospection(source: Introspection): void {
  installed = source;
}

export function introspection(): Introspection {
  if (!installed) {
    throw new Error(
      '[PithyJS] Signal introspection is not installed. Define `__PITHY_TEST__` as `true` in the vitest config that needs it, as `packages/signals/vitest.config.ts` does.'
    );
  }
  return installed;
}
