import { describe, it, expect } from 'vitest';
import { effect, signal } from '@pithyjs/signals';
import {
  clearBoundaryError,
  type BoundaryInfo,
} from '../src/compile/binds/bindErrorBoundary';

function boundary(): BoundaryInfo {
  return {
    element: document.createElement('div'),
    errorSignal: signal<Error | null>(null),
    fallbackElement: null,
    contentPlaceholders: new Map(),
    isActive: true,
  };
}

describe('clearBoundaryError', () => {
  it('does not subscribe the effect it is called from', () => {
    const b = boundary();
    let runs = 0;
    effect(() => {
      runs++;
      clearBoundaryError(b);
    });

    b.errorSignal.set(new Error('boom'));

    expect(runs).toBe(1);
  });
});
