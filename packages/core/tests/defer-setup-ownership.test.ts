import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { signal, computed, onCleanup } from '@pithyjs/signals';
import { bindDeferDirectives as bindDeclared } from '../src/compile/binds/bindDeferDirectives';
import { declareAttrs } from './helpers/declareAttrs';
import { __applyBindings } from '../src/runtime/applyBindings';
import { lazy } from '../src/runtime/lazy';
import { clearModuleCache } from '../src/runtime/module-cache';
import { frag, el } from './applyBindings-helpers';

const bindDeferDirectives: typeof bindDeclared = (fragment, ...rest) => {
  declareAttrs(fragment);
  return bindDeclared(fragment, ...rest);
};

/**
 * Both `@defer` paths invoke the component factory after an `await`, so there
 * is no enclosing owner to inherit — a `computed()` created during the lazy
 * component's setup outlived every unmount. Each path now opens a root around
 * the factory call and disposes it after the instance's own `destroy`.
 */
function throwingProbe() {
  const source = signal(0);
  let recomputes = 0;
  let destroys = 0;

  const Probe = () => {
    computed(() => {
      recomputes += 1;
      return source();
    }).subscribe(() => {});
    // An ancestor of the insertion parent: `insertBefore` throws
    // HierarchyRequestError after setup has already run.
    return { el: document.body, destroy: () => void (destroys += 1) };
  };

  return {
    source,
    Probe,
    recomputes: () => recomputes,
    destroys: () => destroys,
  };
}

function throwingCleanupProbe() {
  let destroys = 0;

  const Probe = () => {
    onCleanup(() => {
      throw new Error('setup cleanup blew up');
    });
    const node = document.createElement('span');
    node.className = 'deferred-probe';
    return { el: node, destroy: () => void (destroys += 1) };
  };

  return { Probe, destroys: () => destroys };
}

function ownershipProbe() {
  const source = signal(0);
  let recomputes = 0;

  const Probe = () => {
    computed(() => {
      recomputes += 1;
      return source();
    }).subscribe(() => {});
    const node = document.createElement('span');
    node.className = 'deferred-probe';
    return { el: node, destroy: () => {} };
  };

  return { source, Probe, recomputes: () => recomputes };
}

const settle = () => new Promise(resolve => setTimeout(resolve, 20));

describe('deferred component setup owns what it creates', () => {
  let container: HTMLElement;

  beforeEach(() => {
    clearModuleCache();
    container = document.createElement('div');
    document.body.appendChild(container);
  });

  afterEach(() => {
    container.remove();
  });

  it('disposes a setup computed when a JIT-deferred component unmounts', async () => {
    const probe = ownershipProbe();
    const show = signal(false);
    const lazyComponent = lazy(
      () => Promise.resolve({ default: probe.Probe }),
      { key: 'jit-defer-ownership' }
    );

    const element = document.createElement('div');
    element.setAttribute('data-defer', 'when');
    element.setAttribute('data-load', 'lazyComponent');
    element.setAttribute('data-when', 'show()');
    container.appendChild(element);

    bindDeferDirectives(
      container as unknown as DocumentFragment,
      { lazyComponent, show },
      []
    );

    show.set(true);
    await settle();
    expect(container.querySelector('.deferred-probe')).not.toBeNull();

    probe.source.set(1);
    const afterMount = probe.recomputes();
    expect(afterMount, 'the computed never recomputed at all').toBeGreaterThan(
      1
    );

    show.set(false);
    expect(container.querySelector('.deferred-probe')).toBeNull();

    probe.source.set(2);
    expect(
      probe.recomputes(),
      'the setup computed outlived the deferred component'
    ).toBe(afterMount);
  });

  it('disposes a setup computed when an AOT-deferred component unmounts', async () => {
    const probe = ownershipProbe();
    const show = signal(false);
    const lazyComponent = lazy(
      () => Promise.resolve({ default: probe.Probe }),
      { key: 'aot-defer-ownership' }
    );

    const host = el('div', 'r1');
    const wrapper = document.createElement('div');
    wrapper.appendChild(host);

    __applyBindings(
      frag(wrapper),
      [
        {
          t: 'defer',
          pid: 'r1',
          trigger: 'when',
          load: 'lazyComponent',
          when: 'show()',
        },
      ] as never,
      { lazyComponent, show }
    );
    container.appendChild(wrapper);

    show.set(true);
    await settle();
    expect(wrapper.querySelector('.deferred-probe')).not.toBeNull();

    probe.source.set(1);
    const afterMount = probe.recomputes();
    expect(afterMount, 'the computed never recomputed at all').toBeGreaterThan(
      1
    );

    show.set(false);
    expect(wrapper.querySelector('.deferred-probe')).toBeNull();

    probe.source.set(2);
    expect(
      probe.recomputes(),
      'the setup computed outlived the deferred component'
    ).toBe(afterMount);
  });

  it('releases the instance when a JIT-deferred mount throws mid-insertion', async () => {
    const probe = throwingProbe();
    const show = signal(false);
    const lazyComponent = lazy(
      () => Promise.resolve({ default: probe.Probe }),
      {
        key: 'jit-defer-mount-throw',
      }
    );

    const element = document.createElement('div');
    element.setAttribute('data-defer', 'when');
    element.setAttribute('data-load', 'lazyComponent');
    element.setAttribute('data-when', 'show()');
    container.appendChild(element);

    bindDeferDirectives(
      container as unknown as DocumentFragment,
      { lazyComponent, show },
      []
    );

    show.set(true);
    await settle();
    expect(element.getAttribute('data-defer-state')).toBe('error');
    expect(probe.destroys(), 'destroy was dropped on the failed mount').toBe(1);

    probe.source.set(1);
    const afterFailure = probe.recomputes();
    probe.source.set(2);

    expect(probe.recomputes(), 'the setup root outlived the failed mount').toBe(
      afterFailure
    );
  });

  it('releases the instance when an AOT-deferred mount throws mid-insertion', async () => {
    const probe = throwingProbe();
    const show = signal(false);
    const lazyComponent = lazy(
      () => Promise.resolve({ default: probe.Probe }),
      {
        key: 'aot-defer-mount-throw',
      }
    );

    const host = el('div', 'r1');
    const wrapper = document.createElement('div');
    wrapper.appendChild(host);

    __applyBindings(
      frag(wrapper),
      [
        {
          t: 'defer',
          pid: 'r1',
          trigger: 'when',
          load: 'lazyComponent',
          when: 'show()',
        },
      ] as never,
      { lazyComponent, show }
    );
    container.appendChild(wrapper);

    show.set(true);
    await settle();
    expect(host.getAttribute('data-defer-state')).toBe('error');
    expect(probe.destroys(), 'destroy was dropped on the failed mount').toBe(1);

    probe.source.set(1);
    const afterFailure = probe.recomputes();
    probe.source.set(2);

    expect(probe.recomputes(), 'the setup root outlived the failed mount').toBe(
      afterFailure
    );
  });

  it('finishes a JIT-deferred unmount when a setup cleanup throws', async () => {
    const probe = throwingCleanupProbe();
    const show = signal(false);
    const lazyComponent = lazy(
      () => Promise.resolve({ default: probe.Probe }),
      {
        key: 'jit-defer-cleanup-throw',
      }
    );

    const element = document.createElement('div');
    element.setAttribute('data-defer', 'when');
    element.setAttribute('data-load', 'lazyComponent');
    element.setAttribute('data-when', 'show()');
    container.appendChild(element);

    bindDeferDirectives(
      container as unknown as DocumentFragment,
      { lazyComponent, show },
      []
    );

    show.set(true);
    await settle();
    expect(container.querySelector('.deferred-probe')).not.toBeNull();

    show.set(false);

    expect(probe.destroys()).toBe(1);
    expect(
      container.querySelector('.deferred-probe'),
      'the node survived an unmount aborted by a throwing cleanup'
    ).toBeNull();
    expect(element.getAttribute('data-defer-state')).toBe('pending');
  });

  it('finishes an AOT-deferred unmount when a setup cleanup throws', async () => {
    const probe = throwingCleanupProbe();
    const show = signal(false);
    const lazyComponent = lazy(
      () => Promise.resolve({ default: probe.Probe }),
      {
        key: 'aot-defer-cleanup-throw',
      }
    );

    const host = el('div', 'r1');
    const wrapper = document.createElement('div');
    wrapper.appendChild(host);

    __applyBindings(
      frag(wrapper),
      [
        {
          t: 'defer',
          pid: 'r1',
          trigger: 'when',
          load: 'lazyComponent',
          when: 'show()',
        },
      ] as never,
      { lazyComponent, show }
    );
    container.appendChild(wrapper);

    show.set(true);
    await settle();
    expect(wrapper.querySelector('.deferred-probe')).not.toBeNull();

    show.set(false);

    expect(probe.destroys()).toBe(1);
    expect(
      wrapper.querySelector('.deferred-probe'),
      'the node survived an unmount aborted by a throwing cleanup'
    ).toBeNull();
    expect(host.getAttribute('data-defer-state')).toBe('pending');
  });
});
