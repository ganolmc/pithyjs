import { describe, it, expect } from 'vitest';
import { computed, signal } from '@pithyjs/signals';
import { html } from '../src/runtime/html';
import { __applyBindings } from '../src/runtime/applyBindings';
import { frag, el } from './applyBindings-helpers';

/**
 * A `computed()` created during component setup has no enclosing effect to own
 * it — the `{ el, destroy }` pattern runs outside every reactive context — so
 * its derived effect used to outlive the instance and keep recomputing forever.
 * Both instantiation seams now open a root for the setup call and dispose it
 * with the instance.
 */
function ownershipProbe() {
  const source = signal(0);
  let recomputes = 0;

  const Probe = () => {
    computed(() => {
      recomputes += 1;
      return source();
    }).subscribe(() => {});
    return { el: document.createElement('span'), destroy: () => {} };
  };

  return { source, Probe, recomputes: () => recomputes };
}

describe('component setup owns what it creates', () => {
  it('disposes a setup computed when a JIT-bound component is destroyed', () => {
    const probe = ownershipProbe();

    const result = html(`<div><Probe></Probe></div>`, {
      Probe: probe.Probe,
      __importedIdentifiers: new Set(['Probe']),
    });

    probe.source.set(1);
    const afterMount = probe.recomputes();
    expect(afterMount, 'the computed never recomputed at all').toBeGreaterThan(
      1
    );

    result.destroy();
    probe.source.set(2);

    expect(
      probe.recomputes(),
      'the setup computed outlived the component'
    ).toBe(afterMount);
  });

  it('disposes a setup computed when an AOT-bound component is destroyed', () => {
    const probe = ownershipProbe();

    const result = __applyBindings(
      frag(el('probe', 'r1')),
      [{ t: 'comp', pid: 'r1', tag: 'Probe', props: {} }],
      { Probe: probe.Probe }
    );

    probe.source.set(1);
    const afterMount = probe.recomputes();
    expect(afterMount, 'the computed never recomputed at all').toBeGreaterThan(
      1
    );

    result.destroy();
    probe.source.set(2);

    expect(
      probe.recomputes(),
      'the setup computed outlived the component'
    ).toBe(afterMount);
  });

  it('disposes an inner component setup computed through the outer destroy', () => {
    const inner = ownershipProbe();
    const outer = ownershipProbe();

    const Outer = () => {
      const built = outer.Probe();
      const rendered = html(`<div><Inner></Inner></div>`, {
        Inner: inner.Probe,
        __importedIdentifiers: new Set(['Inner']),
      });
      return {
        el: rendered.el,
        destroy: () => {
          rendered.destroy();
          built.destroy();
        },
      };
    };

    const result = html(`<section><Outer></Outer></section>`, {
      Outer,
      __importedIdentifiers: new Set(['Outer']),
    });

    outer.source.set(1);
    inner.source.set(1);
    const outerAfterMount = outer.recomputes();
    const innerAfterMount = inner.recomputes();
    expect(
      outerAfterMount,
      'the outer computed never recomputed'
    ).toBeGreaterThan(1);
    expect(
      innerAfterMount,
      'the inner computed never recomputed'
    ).toBeGreaterThan(1);

    result.destroy();
    outer.source.set(2);
    inner.source.set(2);

    expect(
      outer.recomputes(),
      'the outer setup computed outlived the tree'
    ).toBe(outerAfterMount);
    expect(
      inner.recomputes(),
      'the inner setup computed outlived the tree'
    ).toBe(innerAfterMount);
  });
});
