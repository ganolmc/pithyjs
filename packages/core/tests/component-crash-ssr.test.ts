/**
 * BUG-018 — a component that crashes during render must not be silently
 * dropped when the render is a static/server render.
 *
 * Both binder paths (JIT `bindComponentTags`, AOT `applyComponent`) used to
 * log `crashed during render` and skip the component, leaving the raw custom
 * tag in the document. Nothing downstream noticed, so `pithy-ssg` reported
 * `Rendered: N/N`, `Failed: 0` and exited 0 while shipping HTML with the
 * component missing.
 *
 * The fix does NOT throw at the crash site — it degrades exactly as before and
 * additionally RECORDS the crash, and `collectUnhandledSSRRenderCrashes()`
 * reports whatever is still recorded once the render finishes. Recording rather
 * than throwing keeps the decision at the end of the render, where the finished
 * tree is available, instead of at a point where a detached subtree makes it
 * unanswerable.
 *
 * A record is retracted ONLY by a re-attempt at the same element
 * (`clearSSRRenderCrash`) — never by finding a boundary above it afterwards. A
 * boundary *existing* is not the same as that boundary having *handled* the
 * crash, and conflating the two reintroduces BUG-018; see the comment on
 * `collectUnhandledSSRRenderCrashes`.
 *
 * The contract these tests lock in:
 *   - SSR + no boundary in scope  -> degrade as before, but RECORD the crash.
 *   - browser/dev + no boundary   -> unchanged: log and degrade, record nothing.
 *   - boundary in scope           -> unchanged in BOTH modes: the boundary wins,
 *                                    and nothing is left recorded.
 *   - a branch or loop item built detached under a boundary, JIT or AOT
 *                                 -> attempted once; the boundary resolved
 *                                    through the branch's anchor catches it.
 *   - the same with no boundary   -> still recorded.
 *
 * `renderToString` turning a surviving record into a failed route is covered in
 * `packages/ssr/src/server/tests/render-component-crash.test.ts`.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { bindComponentTags } from '../src/compile/binds/bindComponentsTags';
import { applyComponent } from '../src/runtime/bindings/applyComponent';
import { html } from '../src/runtime/html';
import { renderChildren } from '../src/compile/renderChildren';
import { __applyBindings } from '../src/runtime/applyBindings';
import {
  registerBoundary,
  boundaryForElement,
  withBranchBoundary,
  type BoundaryInfo,
} from '../src/compile/binds/bindErrorBoundary';
import {
  collectUnhandledSSRRenderCrashes,
  deferCrash,
  resetSSRRenderCrashes,
  resolveAttributedCrashes,
  withinRender,
} from '../src/compile/ssrCrashes';
import type { CompDesc } from '../src/runtime/bindings/types';
import { isRenderableComponentEl } from '../src/compile/componentResult';
import { Window } from 'happy-dom';
import { effect, signal, type Signal } from '@pithyjs/signals';

const CRASH_MESSAGE = 'BUG-018 render probe';

/** The `{ el, destroy }` contract a component returns — `el` is any node. */
type ComponentResultLike = { el: Node; destroy: () => void };

/** A component that always throws during render. */
const Boom = () => {
  throw new Error(CRASH_MESSAGE);
};

/** Set `__PITHY_SSR__` and return a restorer for `afterEach`. */
function setSSR(value: boolean | undefined): void {
  const g = globalThis as Record<string, unknown>;
  if (value === undefined) delete g.__PITHY_SSR__;
  else g.__PITHY_SSR__ = value;
}

/** Snapshot the flag so SSR mode never leaks into a sibling test file. */
const previousSSRFlag = (globalThis as Record<string, unknown>)
  .__PITHY_SSR__ as boolean | undefined;

beforeEach(() => {
  // The collector is module-global, exactly as it is during a real render.
  resetSSRRenderCrashes();
});

afterEach(() => {
  setSSR(previousSSRFlag);
  resetSSRRenderCrashes();
  vi.restoreAllMocks();
});

/**
 * `<div><boom></boom></div>`, optionally an error-boundary host.
 *
 * The root is attached to `document.body` so `el.closest()` behaves as it does
 * in a real render; `aotScope` does the same.
 */
function jitScope(withBoundary: boolean): {
  root: HTMLElement;
  ctx: Record<string, unknown>;
  disposers: (() => void)[];
} {
  const root = document.createElement('div');
  root.innerHTML = '<boom></boom>';
  const disposers: (() => void)[] = [];
  const ctx: Record<string, unknown> = { Boom };

  if (withBoundary) {
    const err = signal<Error | null>(null);
    ctx.err = err;
    root.setAttribute('data-error', 'err');
    registerBoundary(root, ctx, disposers);
  }

  return { root, ctx, disposers };
}

/** The AOT equivalent: a `<boom data-pid>` inside a host element. */
function aotScope(withBoundary: boolean): {
  root: HTMLElement;
  el: Element;
  desc: CompDesc;
  ctx: Record<string, unknown>;
  disposers: (() => void)[];
  pidMap: Map<string, Element>;
} {
  const root = document.createElement('div');
  const el = document.createElement('boom');
  el.setAttribute('data-pid', 'r1');
  root.appendChild(el);

  const disposers: (() => void)[] = [];
  const ctx: Record<string, unknown> = { Boom };

  if (withBoundary) {
    const err = signal<Error | null>(null);
    ctx.err = err;
    root.setAttribute('data-error', 'err');
    registerBoundary(root, ctx, disposers);
  }

  const pidMap = new Map<string, Element>([['r1', el]]);
  const desc: CompDesc = { t: 'comp', pid: 'r1', tag: 'Boom', props: {} };
  return { root, el, desc, ctx, disposers, pidMap };
}

describe('component render crash — JIT (bindComponentTags)', () => {
  // @codex:example pithy.runtime.ssr-crashes
  it('records the crash in SSR mode when no error boundary is in scope', () => {
    setSSR(true);
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { root, ctx, disposers } = jitScope(false);

    // Deliberately does not throw here — see the file header.
    expect(() => bindComponentTags(root, ctx, disposers)).not.toThrow();

    const unhandled = collectUnhandledSSRRenderCrashes();
    expect(unhandled).toHaveLength(1);
    expect(unhandled[0].tag).toBe('boom');
    expect(unhandled[0].error.message).toBe(CRASH_MESSAGE);

    // Degrading is unchanged: it still logs, and still leaves the raw tag.
    expect(errorSpy).toHaveBeenCalled();
    expect(root.querySelector('boom')).not.toBeNull();
  });

  it('records nothing in the browser when no boundary is in scope', () => {
    setSSR(undefined);
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { root, ctx, disposers } = jitScope(false);

    expect(() => bindComponentTags(root, ctx, disposers)).not.toThrow();

    expect(errorSpy).toHaveBeenCalled();
    expect(String(errorSpy.mock.calls[0][0])).toContain(
      'crashed during render'
    );
    // The unrendered custom tag is still in the document — the documented
    // browser behaviour, deliberately unchanged by BUG-018.
    expect(root.querySelector('boom')).not.toBeNull();
    // Nothing recorded: a dev render must never fail a later SSG route.
    expect(collectUnhandledSSRRenderCrashes()).toHaveLength(0);
  });

  it('lets the error boundary capture the crash in SSR mode, recording nothing', () => {
    setSSR(true);
    const { root, ctx, disposers } = jitScope(true);
    const err = ctx.err as ReturnType<typeof signal<Error | null>>;

    expect(() => bindComponentTags(root, ctx, disposers)).not.toThrow();

    expect(err()).toBeInstanceOf(Error);
    expect(err()!.message).toBe(CRASH_MESSAGE);
    expect(collectUnhandledSSRRenderCrashes()).toHaveLength(0);
  });

  it('lets a boundary claim a crash inside an @if, end to end, recording nothing', () => {
    setSSR(true);
    const err = signal<Error | null>(null);
    const show = signal(true);

    let attempts = 0;
    const CountingBoom = () => {
      attempts++;
      throw new Error(CRASH_MESSAGE);
    };

    const res = html(
      `<div data-error="err">
         <div @if="show()"><Boom></Boom></div>
         <div @fallback>caught: {{ err()?.message }}</div>
       </div>`,
      {
        Boom: CountingBoom,
        err,
        show,
        __importedIdentifiers: new Set(['Boom']),
      }
    );
    const wrap = document.createElement('div');
    wrap.appendChild(res.el as Node);

    expect(attempts).toBe(1);
    expect(err()?.message).toBe(CRASH_MESSAGE);
    expect(wrap.textContent).toContain(`caught: ${CRASH_MESSAGE}`);
    // The raw tag never reaches the output, so nothing was left to report.
    expect(wrap.querySelector('boom')).toBeNull();
    expect(collectUnhandledSSRRenderCrashes()).toHaveLength(0);
  });
});

describe('a component that returns an invalid result', () => {
  // Not a throw, but the same user-visible outcome: the raw tag is left in the
  // document and the subtree never renders. Under SSR that is content silently
  // missing from the emitted HTML, so it must be reported like a crash.

  it('is reported even though nothing was thrown', () => {
    setSSR(true);
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const Bad = () => undefined as unknown as ComponentResultLike;

    const res = html(`<div><Bad></Bad></div>`, {
      Bad,
      __importedIdentifiers: new Set(['Bad']),
    });
    const wrap = document.createElement('div');
    wrap.appendChild(res.el as Node);

    expect(wrap.querySelector('bad')).not.toBeNull();
    const unhandled = collectUnhandledSSRRenderCrashes();
    expect(unhandled).toHaveLength(1);
    expect(unhandled[0].error.message).toContain('Invalid render result');
  });

  it("does not let a retry erase the earlier attempt's crash record", () => {
    setSSR(true);
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(console, 'warn').mockImplementation(() => {});

    // Throws on the detached attempt, returns garbage on the assembled one.
    // Retracting eagerly at the top of each attempt lost the record entirely:
    // no crash reported, raw tag shipped, build green — BUG-018 again, via a
    // different door. Retraction now requires either a genuine success or a
    // boundary actually claiming the error.
    let n = 0;
    const Flaky = () => {
      n++;
      if (n === 1) throw new Error(CRASH_MESSAGE);
      return undefined as unknown as ComponentResultLike;
    };
    const show = signal(true);

    const res = html(`<div><div @if="show()"><Flaky></Flaky></div></div>`, {
      Flaky,
      show,
      __importedIdentifiers: new Set(['Flaky']),
    });
    const wrap = document.createElement('div');
    wrap.appendChild(res.el as Node);

    // A branch failure is not retried, as in a build (BUG-161).
    expect(n).toBe(1);
    expect(wrap.querySelector('flaky')).not.toBeNull();
    expect(collectUnhandledSSRRenderCrashes()).toHaveLength(1);
  });
});

/**
 * AOT equivalents of the malformed-output cases below.
 *
 * Those go through `html()`, which is the JIT binder — so `applyComponent`'s own
 * recording paths had no coverage at all, and deleting them kept the suite
 * green. The two engines share no code here; each needs its own test.
 */
function aotWith(component: () => unknown): {
  root: HTMLElement;
  el: Element;
  desc: CompDesc;
  ctx: Record<string, unknown>;
  disposers: (() => void)[];
  pidMap: Map<string, Element>;
} {
  const root = document.createElement('div');
  const el = document.createElement('boom');
  el.setAttribute('data-pid', 'r1');
  root.appendChild(el);
  return {
    root,
    el,
    desc: { t: 'comp', pid: 'r1', tag: 'Boom', props: {} },
    ctx: { Boom: component },
    disposers: [],
    pidMap: new Map<string, Element>([['r1', el]]),
  };
}

describe('malformed component output — AOT (applyComponent)', () => {
  it('records an invalid render result', () => {
    setSSR(true);
    const Bad = () => undefined;
    const { root, el, desc, ctx, disposers, pidMap } = aotWith(Bad);

    expect(() =>
      applyComponent(desc, el, ctx, disposers, pidMap)
    ).not.toThrow();

    expect(root.querySelector('boom')).not.toBeNull();
    const unhandled = collectUnhandledSSRRenderCrashes();
    expect(unhandled).toHaveLength(1);
    expect(unhandled[0].error.message).toContain('Invalid render result');
  });

  it('records a non-node `el` instead of stringifying it into the output', () => {
    setSSR(true);
    const Nully = () => ({ el: null, destroy: () => {} });
    const { root, el, desc, ctx, disposers, pidMap } = aotWith(Nully);

    expect(() =>
      applyComponent(desc, el, ctx, disposers, pidMap)
    ).not.toThrow();

    expect(root.textContent).not.toContain('null');
    expect(root.querySelector('boom')).not.toBeNull();
    expect(collectUnhandledSSRRenderCrashes()).toHaveLength(1);
  });

  it('records a failed DOM replacement', () => {
    setSSR(true);
    vi.spyOn(console, 'error').mockImplementation(() => {});

    const scope = aotWith(() => ({ el: null, destroy: () => {} }));
    const { root, el, desc, disposers, pidMap } = scope;
    // Returning its own ancestor makes `el.replaceWith(root)` raise
    // HierarchyRequestError: a real node that never reaches the document.
    const ctx: Record<string, unknown> = {
      Boom: () => ({ el: root, destroy: () => {} }),
    };

    expect(() =>
      applyComponent(desc, el, ctx, disposers, pidMap)
    ).not.toThrow();

    expect(root.querySelector('boom')).not.toBeNull();
    expect(collectUnhandledSSRRenderCrashes()).toHaveLength(1);
  });
});

describe('a boundary that does not accept the error', () => {
  // `setBoundaryError` drops an error when the boundary is already showing one
  // and no ancestor boundary is free (React's first-error-wins). A boundary
  // being *in scope* therefore does not mean it *handled* the crash — the same
  // conflation that caused the AOT regression earlier in this PR, one level
  // down. The everyday case is a component inside an active `@fallback`, which
  // is precisely the part of the page the user sees.

  it('reports a crash inside an active fallback — JIT', () => {
    setSSR(true);
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(console, 'warn').mockImplementation(() => {});

    const First = () => {
      throw new Error('first');
    };
    const InFallback = () => {
      throw new Error(CRASH_MESSAGE);
    };
    const err = signal<Error | null>(null);

    const res = html(
      `<div data-error="err">
         <First></First>
         <div @fallback>fb <InFallback></InFallback></div>
       </div>`,
      {
        First,
        InFallback,
        err,
        __importedIdentifiers: new Set(['First', 'InFallback']),
      }
    );
    const wrap = document.createElement('div');
    wrap.appendChild(res.el as Node);

    // The boundary keeps the FIRST error, so the second is nobody's.
    expect(err()?.message).toBe('first');
    const unhandled = collectUnhandledSSRRenderCrashes();
    expect(unhandled).toHaveLength(1);
    expect(unhandled[0].error.message).toBe(CRASH_MESSAGE);
  });

  it('reports a crash inside an active fallback — AOT', () => {
    setSSR(true);
    vi.spyOn(console, 'error').mockImplementation(() => {});

    // The placeholder must live INSIDE the fallback. Erroring a boundary
    // detaches its normal children, so a placeholder there would no longer
    // resolve a boundary at all and would take the no-boundary path instead —
    // passing this test without ever reaching the branch it names.
    const root = document.createElement('div');
    root.setAttribute('data-error', 'err');
    root.appendChild(document.createElement('span'));

    const fallback = document.createElement('div');
    fallback.setAttribute('data-fallback', '');
    const el = document.createElement('boom');
    el.setAttribute('data-pid', 'r1');
    fallback.appendChild(el);
    root.appendChild(fallback);

    const disposers: (() => void)[] = [];
    const err = signal<Error | null>(null);
    const ctx: Record<string, unknown> = { Boom, err };
    registerBoundary(root, ctx, disposers);
    err.set(new Error('first'));

    // Precondition: the boundary really is in scope, so a passing assertion
    // below cannot be the no-boundary path in disguise.
    expect(boundaryForElement(el)).not.toBeNull();

    const desc: CompDesc = { t: 'comp', pid: 'r1', tag: 'Boom', props: {} };
    expect(() =>
      applyComponent(desc, el, ctx, disposers, new Map([['r1', el]]))
    ).not.toThrow();

    // First error wins, so this crash is nobody's — and must be reported.
    expect(err()?.message).toBe('first');
    const unhandled = collectUnhandledSSRRenderCrashes();
    expect(unhandled).toHaveLength(1);
    expect(unhandled[0].error.message).toBe(CRASH_MESSAGE);
  });
});

describe('a sibling detached by an activated boundary', () => {
  it('is not reported — the fallback rendered, so the route is fine (AOT)', () => {
    setSSR(true);
    vi.spyOn(console, 'error').mockImplementation(() => {});

    // The inverse risk of everything else here: a FALSE failure. Activating a
    // boundary detaches its normal children, but `pidMap` was built before that
    // and still holds their entries. A later sibling would then be rendered
    // while detached, resolve no boundary, and be recorded — failing a route
    // whose fallback rendered perfectly well.
    const err = signal<Error | null>(null);
    const First = () => {
      throw new Error('first');
    };
    const Second = () => {
      throw new Error('second');
    };

    const root = document.createDocumentFragment();
    const host = document.createElement('div');
    host.setAttribute('data-pid', 'b1');
    host.setAttribute('data-error', 'err');
    const one = document.createElement('one-comp');
    one.setAttribute('data-pid', 'c1');
    const two = document.createElement('two-comp');
    two.setAttribute('data-pid', 'c2');
    const fallback = document.createElement('div');
    fallback.setAttribute('data-fallback', '');
    fallback.textContent = 'FB';
    host.append(one, two, fallback);
    root.appendChild(host);

    __applyBindings(
      root,
      [
        { t: 'error', pid: 'b1', expr: 'err' },
        { t: 'comp', pid: 'c1', tag: 'First', props: {} },
        { t: 'comp', pid: 'c2', tag: 'Second', props: {} },
      ],
      { First, Second, err }
    );

    // The boundary owns the first error and its fallback is what ships...
    expect(err()?.message).toBe('first');
    expect(host.textContent).toContain('FB');
    // ...so nothing is outstanding, and the route must not fail.
    expect(collectUnhandledSSRRenderCrashes()).toHaveLength(0);
  });
});

describe('the crash registry lives on the globals bridge', () => {
  it('records where a second copy of @pithyjs/core would look', () => {
    setSSR(true);
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const { root, ctx, disposers } = jitScope(false);
    bindComponentTags(root, ctx, disposers);

    // `@pithyjs/ssr` depends on core as a regular dependency, so an app and the
    // SSR package can resolve two physical copies. A module-local registry
    // means `html()` records into one while `renderToString()` collects and
    // resets the other: BUG-018 returns, and the app copy's Map retains DOM for
    // the life of the process. Reading through `globalThis` here is what a
    // second copy would do.
    const shared = (globalThis as { __pithySSRCrashes?: Map<Element, unknown> })
      .__pithySSRCrashes;
    expect(shared).toBeInstanceOf(Map);
    expect(shared!.size).toBe(1);

    // ...and the module's own API sees exactly the same entry.
    expect(collectUnhandledSSRRenderCrashes()).toHaveLength(1);
    expect(shared!.size).toBe(0);
  });
});

describe('isRenderableComponentEl — direct', () => {
  it('accepts anything node-shaped when no Node constructor can be resolved', () => {
    // A guard that cannot check must not reject everything. With neither a realm
    // on the reference nor an ambient `Node` — an edge/worker adapter, or a test
    // injecting a minimal DOM — failing closed would record a crash for EVERY
    // component and fail every route, which is far worse than the malformed
    // output being guarded against.
    const g = globalThis as { Node?: unknown };
    const saved = g.Node;
    try {
      delete g.Node;
      const orphan = { ownerDocument: null } as unknown as Node;
      expect(isRenderableComponentEl({ nodeType: 1 }, orphan)).toBe(true);
      // Still rejects what is not node-shaped at all.
      expect(isRenderableComponentEl({}, orphan)).toBe(false);
      expect(isRenderableComponentEl(null, orphan)).toBe(false);
    } finally {
      g.Node = saved;
    }
  });

  // @codex:example pithy.compile.component-result
  it('accepts a genuine node from ANOTHER realm', () => {
    // A component may legitimately return a node built by a different `Window`:
    // an iframe's `contentDocument`, or a module-level `document` captured under
    // a previous route's happy-dom window. `instanceof` against the local realm
    // says false for those, so a guard built only on it would turn a working
    // component into "invalid render result" — in the browser too, since both
    // binders run this.
    const foreignWindow = new Window();
    const foreign = foreignWindow.document.createElement('span');
    const local = document.createElement('div');

    // Precondition: this really is the cross-realm case, not a local node.
    const LocalNode = (globalThis as unknown as { Node: new () => unknown })
      .Node;
    expect(foreign instanceof LocalNode).toBe(false);

    expect(isRenderableComponentEl(foreign, local)).toBe(true);
  });

  it('still rejects an imitation that only has the shape as own properties', () => {
    // The discriminator between the foreign node above and a hand-made object
    // is own-vs-inherited: a real node gets these from `Node.prototype`.
    const local = document.createElement('div');
    const imitation = {
      nodeType: 1,
      nodeName: 'SPAN',
      cloneNode: () => imitation,
      toString: () => 'BROKEN',
    };
    expect(isRenderableComponentEl(imitation, local)).toBe(false);
  });

  it('rejects a non-node once a real Node constructor is available', () => {
    const real = document.createElement('div');
    expect(isRenderableComponentEl({ nodeType: 1 }, real)).toBe(false);
    expect(isRenderableComponentEl(document.createTextNode('x'), real)).toBe(
      true
    );
    expect(isRenderableComponentEl(real, real)).toBe(true);
  });
});

describe('a second crashing component the boundary hid', () => {
  it('does not fail a route whose fallback rendered correctly (JIT)', () => {
    setSSR(true);
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(console, 'warn').mockImplementation(() => {});

    // Accepting an error synchronously HIDES the boundary's content. With two
    // crashing components in one detached `@if` branch, the detached pass
    // records both; the retry lets the boundary accept the first, which
    // immediately detaches the second — so the second never gets a retry that
    // could retract its record. Left standing, it fails a route whose emitted
    // HTML is complete and shows exactly the fallback the author asked for.
    const First = () => {
      throw new Error('first');
    };
    const Second = () => {
      throw new Error('second');
    };
    const err = signal<Error | null>(null);
    const show = signal(true);

    const res = html(
      `<div data-error="err">
         <div @if="show()"><First></First><Second></Second></div>
         <div @fallback>FB</div>
       </div>`,
      {
        First,
        Second,
        err,
        show,
        __importedIdentifiers: new Set(['First', 'Second']),
      }
    );
    const wrap = document.createElement('div');
    wrap.appendChild(res.el as Node);

    expect(err()?.message).toBe('first');
    expect(wrap.textContent).toContain('FB');
    expect(wrap.querySelector('first')).toBeNull();
    expect(wrap.querySelector('second')).toBeNull();
    expect(collectUnhandledSSRRenderCrashes()).toHaveLength(0);
  });
});

describe('a component returning a node that is not an element', () => {
  it('renders it, rather than narrowing the contract (JIT)', () => {
    setSSR(true);
    vi.spyOn(console, 'warn').mockImplementation(() => {});

    // `replaceWith` accepts any node. An allowlist of element/fragment silently
    // dropped this subtree and recorded a crash for a component that worked.
    const Texty = () =>
      ({
        el: document.createTextNode('hello'),
        destroy: () => {},
      }) satisfies ComponentResultLike;

    const res = html(`<div><Texty></Texty></div>`, {
      Texty,
      __importedIdentifiers: new Set(['Texty']),
    });
    const wrap = document.createElement('div');
    wrap.appendChild(res.el as Node);

    expect(wrap.textContent).toContain('hello');
    expect(wrap.querySelector('texty')).toBeNull();
    expect(collectUnhandledSSRRenderCrashes()).toHaveLength(0);
  });

  it('renders it — AOT', () => {
    setSSR(true);
    const Texty = () =>
      ({
        el: document.createTextNode('hello'),
        destroy: () => {},
      }) satisfies ComponentResultLike;
    const { root, el, desc, disposers, pidMap } = aotWith(Texty);

    expect(() =>
      applyComponent(desc, el, { Boom: Texty }, disposers, pidMap)
    ).not.toThrow();

    expect(root.textContent).toContain('hello');
    expect(collectUnhandledSSRRenderCrashes()).toHaveLength(0);
  });
});

describe('JIT @for under a boundary', () => {
  it('lets the boundary claim a crash in a loop item, recording nothing', () => {
    setSSR(true);
    vi.spyOn(console, 'error').mockImplementation(() => {});

    let attempts = 0;
    const Boom = () => {
      attempts++;
      throw new Error(CRASH_MESSAGE);
    };
    const err = signal<Error | null>(null);
    const items = signal([{ id: 1 }]);

    const res = html(
      `<div data-error="err">
         <div @for="(it, i) of items()" track="it.id"><Boom></Boom></div>
         <div @fallback>FB</div>
       </div>`,
      { Boom, err, items, __importedIdentifiers: new Set(['Boom']) }
    );
    const wrap = document.createElement('div');
    wrap.appendChild(res.el as Node);

    expect(attempts).toBe(1);
    expect(err()?.message).toBe(CRASH_MESSAGE);
    expect(wrap.querySelector('boom')).toBeNull();
    expect(collectUnhandledSSRRenderCrashes()).toHaveLength(0);
  });
});

describe('a component whose `el` only looks like a node', () => {
  // `nodeType` is a plain property, so an object can claim to be an element.
  // `replaceWith` then stringifies it into the page exactly as `null` was.
  const spoof = () =>
    ({
      el: { nodeType: 1, toString: () => 'BROKEN' },
      destroy: () => {},
    }) as unknown as ComponentResultLike;

  it('is reported and never stringified — JIT', () => {
    setSSR(true);
    vi.spyOn(console, 'warn').mockImplementation(() => {});

    const res = html(`<div><Spoof></Spoof></div>`, {
      Spoof: spoof,
      __importedIdentifiers: new Set(['Spoof']),
    });
    const wrap = document.createElement('div');
    wrap.appendChild(res.el as Node);

    expect(wrap.textContent).not.toContain('BROKEN');
    expect(wrap.querySelector('spoof')).not.toBeNull();
    expect(collectUnhandledSSRRenderCrashes()).toHaveLength(1);
  });

  it('cannot pass by supplying its own realm — JIT', () => {
    setSSR(true);
    vi.spyOn(console, 'warn').mockImplementation(() => {});

    // The `Node` constructor must come from a realm we trust. Resolving it from
    // the candidate's own `ownerDocument` let the candidate choose it: naming
    // `Object` makes `instanceof` trivially true.
    const Evil = () =>
      ({
        el: {
          nodeType: 1,
          ownerDocument: { defaultView: { Node: Object } },
          toString: () => 'BROKEN',
        },
        destroy: () => {},
      }) as unknown as ComponentResultLike;

    const res = html(`<div><Evil></Evil></div>`, {
      Evil,
      __importedIdentifiers: new Set(['Evil']),
    });
    const wrap = document.createElement('div');
    wrap.appendChild(res.el as Node);

    expect(wrap.textContent).not.toContain('BROKEN');
    expect(collectUnhandledSSRRenderCrashes()).toHaveLength(1);
  });

  it('cannot pass by supplying its own realm — AOT', () => {
    setSSR(true);
    const evil = () =>
      ({
        el: {
          nodeType: 1,
          ownerDocument: { defaultView: { Node: Object } },
          toString: () => 'BROKEN',
        },
        destroy: () => {},
      }) as unknown as ComponentResultLike;
    const { root, el, desc, disposers, pidMap } = aotWith(evil);

    expect(() =>
      applyComponent(desc, el, { Boom: evil }, disposers, pidMap)
    ).not.toThrow();

    expect(root.textContent).not.toContain('BROKEN');
    expect(collectUnhandledSSRRenderCrashes()).toHaveLength(1);
  });

  it('is reported and never stringified — AOT', () => {
    setSSR(true);
    const { root, el, desc, disposers, pidMap } = aotWith(spoof);

    expect(() =>
      applyComponent(desc, el, { Boom: spoof }, disposers, pidMap)
    ).not.toThrow();

    expect(root.textContent).not.toContain('BROKEN');
    expect(root.querySelector('boom')).not.toBeNull();
    expect(collectUnhandledSSRRenderCrashes()).toHaveLength(1);
  });
});

describe('malformed output under an @error-boundary', () => {
  // The throw path always offered the error to the boundary; the malformed
  // paths recorded directly. So a component under `@error-boundary` that
  // returned garbage left the signal null, rendered no fallback, and failed the
  // route — while the code called it "the same content loss as a crash".

  it('lets the boundary claim an invalid render result — JIT', () => {
    setSSR(true);
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const err = signal<Error | null>(null);
    const Bad = () => undefined as unknown as ComponentResultLike;

    const res = html(
      `<div data-error="err">
         <Bad></Bad>
         <div @fallback>caught: {{ err()?.message }}</div>
       </div>`,
      { Bad, err, __importedIdentifiers: new Set(['Bad']) }
    );
    const wrap = document.createElement('div');
    wrap.appendChild(res.el as Node);

    expect(err()?.message).toContain('Invalid render result');
    expect(wrap.textContent).toContain('caught:');
    // Claimed by the boundary, so the route must NOT fail.
    expect(collectUnhandledSSRRenderCrashes()).toHaveLength(0);
  });

  it('lets the boundary claim an invalid render result — AOT', () => {
    setSSR(true);
    const Bad = () => undefined;
    const { el, desc, ctx, disposers, pidMap } = aotScope(true);
    ctx.Boom = Bad;
    const err = ctx.err as ReturnType<typeof signal<Error | null>>;

    expect(() =>
      applyComponent(desc, el, ctx, disposers, pidMap)
    ).not.toThrow();

    expect(err()?.message).toContain('Invalid render result');
    expect(collectUnhandledSSRRenderCrashes()).toHaveLength(0);
  });

  it('still reports it when no boundary accepts', () => {
    setSSR(true);
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const Bad = () => undefined as unknown as ComponentResultLike;

    const res = html(`<div><Bad></Bad></div>`, {
      Bad,
      __importedIdentifiers: new Set(['Bad']),
    });
    const wrap = document.createElement('div');
    wrap.appendChild(res.el as Node);

    expect(wrap.querySelector('bad')).not.toBeNull();
    expect(collectUnhandledSSRRenderCrashes()).toHaveLength(1);
  });
});

describe('a component whose DOM replacement fails', () => {
  it('is reported, because the raw tag is left exactly as a crash would leave it', () => {
    setSSR(true);
    vi.spyOn(console, 'error').mockImplementation(() => {});

    const root = document.createElement('div');
    root.innerHTML = '<selfy></selfy>';
    // Returns its own ancestor, so `el.replaceWith(root)` raises
    // HierarchyRequestError. The component "succeeded" and produced a real
    // node; it simply never reached the document.
    const Selfy = () => ({ el: root, destroy: () => {} });

    expect(() => bindComponentTags(root, { Selfy }, [])).not.toThrow();

    expect(root.querySelector('selfy')).not.toBeNull();
    expect(collectUnhandledSSRRenderCrashes()).toHaveLength(1);
  });
});

describe('a component whose `el` is not a node', () => {
  // `'el' in out` is a presence check, not a type check. `{ el: null }` passed
  // it, and `el.replaceWith(null)` does not throw — the DOM stringifies the
  // argument, so the page shipped the literal text `null`. Worse than the raw
  // unrendered tag BUG-018 was about, which at least renders as nothing.

  it('is reported, and never stringified into the output', () => {
    setSSR(true);
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const Nully = () =>
      ({ el: null, destroy: () => {} }) as unknown as ComponentResultLike;

    const res = html(`<div><Nully></Nully></div>`, {
      Nully,
      __importedIdentifiers: new Set(['Nully']),
    });
    const wrap = document.createElement('div');
    wrap.appendChild(res.el as Node);

    // The literal string `null` must never reach the emitted HTML.
    expect(wrap.textContent).not.toContain('null');
    // Degrades to the raw tag, exactly like any other invalid result...
    expect(wrap.querySelector('nully')).not.toBeNull();
    // ...and is reported rather than passing as a success.
    expect(collectUnhandledSSRRenderCrashes()).toHaveLength(1);
  });

  it("cannot be used by a retry to erase the first attempt's record", () => {
    setSSR(true);
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(console, 'warn').mockImplementation(() => {});

    let n = 0;
    const Flaky = () => {
      n++;
      if (n === 1) throw new Error(CRASH_MESSAGE);
      return { el: null, destroy: () => {} } as unknown as ComponentResultLike;
    };
    const show = signal(true);

    const res = html(`<div><div @if="show()"><Flaky></Flaky></div></div>`, {
      Flaky,
      show,
      __importedIdentifiers: new Set(['Flaky']),
    });
    const wrap = document.createElement('div');
    wrap.appendChild(res.el as Node);

    // A branch failure is not retried, as in a build (BUG-161).
    expect(n).toBe(1);
    expect(wrap.textContent).not.toContain('null');
    expect(collectUnhandledSSRRenderCrashes()).toHaveLength(1);
  });
});

describe('component render crash — AOT (applyComponent)', () => {
  it('records the crash in SSR mode when no error boundary is in scope', () => {
    setSSR(true);
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { root, el, desc, ctx, disposers, pidMap } = aotScope(false);

    expect(() =>
      applyComponent(desc, el, ctx, disposers, pidMap)
    ).not.toThrow();

    const unhandled = collectUnhandledSSRRenderCrashes();
    expect(unhandled).toHaveLength(1);
    expect(unhandled[0].error.message).toBe(CRASH_MESSAGE);

    expect(errorSpy).toHaveBeenCalled();
    expect(root.querySelector('boom')).not.toBeNull();
  });

  it('records nothing in the browser when no boundary is in scope', () => {
    setSSR(undefined);
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { root, el, desc, ctx, disposers, pidMap } = aotScope(false);

    expect(() =>
      applyComponent(desc, el, ctx, disposers, pidMap)
    ).not.toThrow();

    expect(errorSpy).toHaveBeenCalled();
    expect(String(errorSpy.mock.calls[0][0])).toContain('crashed');
    expect(root.querySelector('boom')).not.toBeNull();
    expect(collectUnhandledSSRRenderCrashes()).toHaveLength(0);
  });

  it('lets the error boundary capture the crash in SSR mode, recording nothing', () => {
    setSSR(true);
    const { el, desc, ctx, disposers, pidMap } = aotScope(true);
    const err = ctx.err as ReturnType<typeof signal<Error | null>>;

    expect(() =>
      applyComponent(desc, el, ctx, disposers, pidMap)
    ).not.toThrow();

    expect(err()).toBeInstanceOf(Error);
    expect(err()!.message).toBe(CRASH_MESSAGE);
    expect(collectUnhandledSSRRenderCrashes()).toHaveLength(0);
  });

  function detachedBranch(boundary: boolean) {
    const err = signal<Error | null>(null);
    const ctx: Record<string, unknown> = { Boom, err, show: () => true };

    const root = document.createDocumentFragment();
    const host = document.createElement('div');
    host.setAttribute('data-pid', 'b1');
    if (boundary) host.setAttribute('data-error', 'err');
    host.appendChild(document.createComment('if:r1'));
    root.appendChild(host);

    const factory = (fctx: Record<string, unknown>) => {
      const branch = document.createDocumentFragment();
      const boom = document.createElement('boom');
      boom.setAttribute('data-pid', 'c1');
      branch.appendChild(boom);
      return __applyBindings(
        branch,
        [{ t: 'comp', pid: 'c1', tag: 'Boom', props: {} }],
        fctx
      );
    };

    __applyBindings(
      root,
      [
        ...(boundary ? [{ t: 'error' as const, pid: 'b1', expr: 'err' }] : []),
        { t: 'if', pid: 'r1', branches: [{ expr: 'show()', factory }] },
      ],
      ctx
    );
    return { err, host };
  }

  it('lets a boundary claim a crash inside a DETACHED structural branch', () => {
    setSSR(true);
    vi.spyOn(console, 'error').mockImplementation(() => {});

    const { err, host } = detachedBranch(true);

    expect(err()?.message).toBe(CRASH_MESSAGE);
    expect(host.querySelector('boom')).toBeNull();
    expect(collectUnhandledSSRRenderCrashes()).toHaveLength(0);
  });

  it('still reports a crash inside a DETACHED structural branch with no boundary', () => {
    setSSR(true);
    vi.spyOn(console, 'error').mockImplementation(() => {});

    const { host } = detachedBranch(false);

    expect(host.querySelector('boom')).not.toBeNull();
    const unhandled = collectUnhandledSSRRenderCrashes();
    expect(unhandled).toHaveLength(1);
    expect(unhandled[0].error.message).toBe(CRASH_MESSAGE);
  });
});

describe('a crash still held when the render collects its crashes', () => {
  it('is recorded, not delivered to a boundary it reached too late', () => {
    setSSR(true);
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const err = signal<Error | null>(null);
    const host = document.createElement('div');
    host.setAttribute('data-error', 'err');
    const anchor = document.createComment('if:r1');
    host.appendChild(anchor);
    registerBoundary(host, { err }, []);

    const boom = document.createElement('boom');
    withBranchBoundary(anchor, () =>
      deferCrash(boom, 'Boom', new Error(CRASH_MESSAGE))
    );
    host.appendChild(boom);

    const unhandled = collectUnhandledSSRRenderCrashes();
    expect(unhandled).toHaveLength(1);
    expect(err()).toBeNull();
  });
});

describe('resetSSRRenderCrashes', () => {
  it('drops crashes still held for a boundary', () => {
    setSSR(true);
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const host = document.createElement('div');
    host.setAttribute('data-error', 'err');
    const anchor = document.createComment('if:r1');
    host.appendChild(anchor);
    withBranchBoundary(anchor, () =>
      deferCrash(document.createElement('boom'), 'Boom', new Error('held'))
    );

    resetSSRRenderCrashes();
    expect(collectUnhandledSSRRenderCrashes()).toHaveLength(0);
  });
});

describe('a crash attributed outside any render', () => {
  it('waits to the end of the task, so content inserted right after reaches its boundary', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const err = signal<Error | null>(null);
    const host = document.createElement('div');
    host.setAttribute('data-error', 'err');
    const anchor = document.createComment('slot');
    host.appendChild(anchor);
    registerBoundary(host, { err }, []);

    const boom = document.createElement('boom');
    withBranchBoundary(anchor, () =>
      deferCrash(boom, 'Boom', new Error(CRASH_MESSAGE))
    );
    host.appendChild(boom);
    await Promise.resolve();

    expect(err()?.message).toBe(CRASH_MESSAGE);
  });
});

describe('a render that fails', () => {
  it("reports only its own crashes, and leaves another render's waiting one alone", async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const err = signal<Error | null>(null);
    const host = document.createElement('div');
    host.setAttribute('data-error', 'err');
    const anchor = document.createComment('slot');
    host.appendChild(anchor);
    registerBoundary(host, { err }, []);
    const boom = document.createElement('boom');
    withBranchBoundary(anchor, () =>
      deferCrash(boom, 'Boom', new Error(CRASH_MESSAGE))
    );

    expect(() =>
      withinRender(() => {
        throw new Error('unrelated');
      })
    ).toThrow('unrelated');
    host.appendChild(boom);
    await Promise.resolve();

    expect(err()?.message).toBe(CRASH_MESSAGE);
  });
});

describe('a visible component that fails again', () => {
  for (const binder of ['JIT', 'AOT'] as const)
    for (const [when, between, oneRender] of [
      [
        'in a later render, its boundary showing another error',
        (outer: Signal<Error | null>) => {
          outer.set(null);
          outer.set(new Error('unrelated'));
        },
        false,
      ],
      ['in the same render', () => {}, true],
      [
        'in the same render, its boundary cleared and set to the same error',
        (outer: Signal<Error | null>) => {
          const shown = outer();
          outer.set(null);
          outer.set(shown);
        },
        true,
      ],
    ] as const)
      it(`is reported ${when} — ${binder}`, () => {
        setSSR(true);
        vi.spyOn(console, 'error').mockImplementation(() => {});
        vi.spyOn(console, 'warn').mockImplementation(() => {});

        const outer = signal<Error | null>(null);
        const inner = signal<Error | null>(new Error('inner'));
        let attempt = 0;
        const RetryCard = () => {
          throw new Error(
            ++attempt === 1 ? 'first failure' : 'separate failure'
          );
        };
        const root = document.createElement('div');
        root.innerHTML =
          '<div data-error="inner"><div data-fallback><retrycard data-pid="r1"></retrycard></div></div><p data-fallback>Outer fallback</p>';
        root.setAttribute('data-error', 'outer');
        document.body.appendChild(root);
        const ctx: Record<string, unknown> = { RetryCard, outer, inner };
        const disposers: (() => void)[] = [];
        registerBoundary(root, ctx, disposers);
        registerBoundary(root.firstElementChild as Element, ctx, disposers);
        const card = root.querySelector('retrycard') as Element;
        const bind = () => {
          if (binder === 'JIT') bindComponentTags(root, ctx, disposers);
          else
            applyComponent(
              { t: 'comp', pid: 'r1', tag: 'RetryCard', props: {} },
              card,
              ctx,
              disposers,
              new Map([['r1', card]])
            );
        };
        const twice = () => {
          bind();
          expect(outer()?.message).toBe('first failure');
          between(outer);
          bind();
        };

        if (oneRender) withinRender(twice);
        else
          withinRender(() => {
            bind();
            expect(outer()?.message).toBe('first failure');
            expect(collectUnhandledSSRRenderCrashes()).toEqual([]);
            between(outer);
          });
        if (!oneRender) withinRender(bind);
        const unhandled = collectUnhandledSSRRenderCrashes();
        expect(card.isConnected).toBe(true);
        expect(unhandled.map(c => c.error.message)).toEqual([
          'separate failure',
        ]);

        for (const dispose of disposers) dispose();
        root.remove();
      });
});

describe('a component a portal moves out of the boundary that took its failure', () => {
  for (const branch of [false, true])
    for (const target of ['connected', 'attached later'] as const)
      it(`is reported when it fails again visible there, target ${target}${branch ? ', in a branch' : ''} — JIT`, () => {
        setSSR(true);
        vi.spyOn(console, 'error').mockImplementation(() => {});
        vi.spyOn(console, 'warn').mockImplementation(() => {});

        const outer = signal<Error | null>(null);
        const inner = signal<Error | null>(new Error('inner'));
        let attempt = 0;
        const RetryCard = () => {
          throw new Error(++attempt === 1 ? 'first failure' : 'second failure');
        };
        const aside = document.createElement('aside');
        const Portal = () => {
          const content = renderChildren();
          if (target === 'connected') document.body.appendChild(aside);
          aside.append(content.el as Node);
          bindComponentTags(aside, { RetryCard }, []);
          if (target === 'attached later') document.body.appendChild(aside);
          return { el: document.createComment('portal'), destroy() {} };
        };

        const res = html(
          `<div data-error="outer"><Portal>${branch ? '<section @if="on()">' : ''}<div data-error="inner"><p data-fallback><RetryCard></RetryCard></p></div>${branch ? '</section>' : ''}</Portal><p data-fallback>Outer fallback</p></div>`,
          {
            Portal,
            RetryCard,
            outer,
            inner,
            on: () => true,
            __importedIdentifiers: new Set(['Portal', 'RetryCard']),
          }
        );
        document.body.appendChild(res.el as Node);

        expect(attempt).toBe(2);
        expect(outer()?.message).toBe('first failure');
        expect(aside.querySelector('retrycard')).not.toBeNull();
        expect(
          collectUnhandledSSRRenderCrashes().map(c => c.error.message)
        ).toEqual(['second failure']);
        res.destroy?.();
        aside.remove();
      });
});

describe('a component a portal leaves visible beside a free ancestor boundary', () => {
  for (const ssr of [true, false])
    for (const branch of [false, true])
      for (const target of ['connected', 'attached later'] as const)
        it(`gives its second failure to that ancestor, target ${target}${ssr ? ', static' : ''}${branch ? ', in a branch' : ''} — JIT`, () => {
          setSSR(ssr || undefined);
          vi.spyOn(console, 'error').mockImplementation(() => {});
          vi.spyOn(console, 'warn').mockImplementation(() => {});

          const top = signal<Error | null>(null);
          const outer = signal<Error | null>(null);
          const inner = signal<Error | null>(new Error('inner'));
          let attempt = 0;
          const RetryCard = () => {
            throw new Error(
              ++attempt === 1 ? 'first failure' : 'second failure'
            );
          };
          const app = document.createElement('div');
          document.body.appendChild(app);
          const aside = document.createElement('aside');
          const Portal = () => {
            const content = renderChildren();
            if (target === 'connected') app.appendChild(aside);
            aside.append(content.el as Node);
            bindComponentTags(aside, { RetryCard }, []);
            if (target === 'attached later') app.appendChild(aside);
            return { el: document.createComment('portal'), destroy() {} };
          };

          const res = html(
            `<main data-error="top"><div data-error="outer"><Portal>${branch ? '<section @if="on()">' : ''}<div data-error="inner"><p data-fallback><RetryCard></RetryCard></p></div>${branch ? '</section>' : ''}</Portal><p data-fallback>Outer fallback</p></div><p data-fallback>Top fallback</p></main>`,
            {
              Portal,
              RetryCard,
              top,
              outer,
              inner,
              on: () => true,
              __importedIdentifiers: new Set(['Portal', 'RetryCard']),
            }
          );
          app.prepend(res.el as Node);

          expect(attempt).toBe(2);
          expect(outer()?.message).toBe('first failure');
          expect(top()?.message).toBe('second failure');
          expect(collectUnhandledSSRRenderCrashes()).toEqual([]);
          res.destroy?.();
          app.remove();
        });
});

describe('a component a portal moves out of the boundary that took its failure, then renders', () => {
  for (const branch of [false, true])
    for (const target of ['connected', 'attached later'] as const)
      it(`is not reported once a later bind succeeds, target ${target}${branch ? ', in a branch' : ''} — JIT`, () => {
        setSSR(true);
        vi.spyOn(console, 'error').mockImplementation(() => {});
        vi.spyOn(console, 'warn').mockImplementation(() => {});

        const outer = signal<Error | null>(null);
        const inner = signal<Error | null>(new Error('inner'));
        let attempt = 0;
        const RetryCard = () => {
          if (++attempt < 3) throw new Error(`failure ${attempt}`);
          const el = document.createElement('strong');
          el.textContent = 'Recovered';
          return { el, destroy() {} };
        };
        const aside = document.createElement('aside');
        const Portal = () => {
          const content = renderChildren();
          if (target === 'connected') document.body.appendChild(aside);
          aside.append(content.el as Node);
          bindComponentTags(aside, { RetryCard }, []);
          bindComponentTags(aside, { RetryCard }, []);
          if (target === 'attached later') document.body.appendChild(aside);
          return { el: document.createComment('portal'), destroy() {} };
        };

        const res = html(
          `<div data-error="outer"><Portal>${branch ? '<section @if="on()">' : ''}<div data-error="inner"><p data-fallback><RetryCard></RetryCard></p></div>${branch ? '</section>' : ''}</Portal><p data-fallback>Outer fallback</p></div>`,
          {
            Portal,
            RetryCard,
            outer,
            inner,
            on: () => true,
            __importedIdentifiers: new Set(['Portal', 'RetryCard']),
          }
        );
        document.body.appendChild(res.el as Node);

        expect(attempt).toBe(3);
        expect(aside.querySelector('strong')?.textContent).toBe('Recovered');
        expect(collectUnhandledSSRRenderCrashes()).toEqual([]);
        res.destroy?.();
        aside.remove();
      });
});

describe('the fallback of the ancestor that takes a portaled retry', () => {
  for (const target of ['connected', 'attached later'] as const)
    it(`reads its error in a static render, target ${target} — JIT`, () => {
      setSSR(true);
      vi.spyOn(console, 'error').mockImplementation(() => {});
      vi.spyOn(console, 'warn').mockImplementation(() => {});

      const top = signal<Error | null>(null);
      const outer = signal<Error | null>(null);
      const inner = signal<Error | null>(new Error('inner'));
      let attempt = 0;
      const RetryCard = () => {
        throw new Error(++attempt === 1 ? 'first failure' : 'second failure');
      };
      let shown: unknown = 'not mounted';
      const Details = (props: { err?: Error | null }) => {
        shown = props.err?.message;
        return { el: document.createElement('span'), destroy() {} };
      };
      const app = document.createElement('div');
      document.body.appendChild(app);
      const aside = document.createElement('aside');
      const Portal = () => {
        const content = renderChildren();
        if (target === 'connected') app.appendChild(aside);
        aside.append(content.el as Node);
        bindComponentTags(aside, { RetryCard }, []);
        if (target === 'attached later') app.appendChild(aside);
        return { el: document.createComment('portal'), destroy() {} };
      };

      const res = html(
        `<main data-error="top"><div data-error="outer"><Portal><div data-error="inner"><p data-fallback><RetryCard></RetryCard></p></div></Portal><p data-fallback>Outer fallback</p></div><p data-fallback>{{ top()?.message || 'Pending error' }}<Details err="top()"></Details></p></main>`,
        {
          Portal,
          RetryCard,
          Details,
          top,
          outer,
          inner,
          __importedIdentifiers: new Set(['Portal', 'RetryCard', 'Details']),
        }
      );
      app.prepend(res.el as Node);

      expect(top()?.message).toBe('second failure');
      expect(app.querySelector('main > p')?.textContent).toContain(
        'second failure'
      );
      expect(shown).toBe('second failure');
      expect(collectUnhandledSSRRenderCrashes()).toEqual([]);
      res.destroy?.();
      app.remove();
    });
});

describe('a held retry the ancestor it reaches makes render again', () => {
  for (const target of ['connected', 'attached later'] as const)
    it(`is not reported, target ${target} — JIT`, () => {
      setSSR(true);
      vi.spyOn(console, 'error').mockImplementation(() => {});
      vi.spyOn(console, 'warn').mockImplementation(() => {});

      const top = signal<Error | null>(null);
      const outer = signal<Error | null>(null);
      const inner = signal<Error | null>(new Error('inner'));
      let attempt = 0;
      const RetryCard = () => {
        if (++attempt < 4) throw new Error(`failure ${attempt}`);
        const el = document.createElement('strong');
        el.textContent = 'Recovered';
        return { el, destroy() {} };
      };
      const app = document.createElement('div');
      document.body.appendChild(app);
      const aside = document.createElement('aside');
      const disposeEffect = effect(() => {
        if (top()) bindComponentTags(aside, { RetryCard }, []);
      });
      const Portal = () => {
        const content = renderChildren();
        if (target === 'connected') app.appendChild(aside);
        aside.append(content.el as Node);
        bindComponentTags(aside, { RetryCard }, []);
        bindComponentTags(aside, { RetryCard }, []);
        if (target === 'attached later') app.appendChild(aside);
        return { el: document.createComment('portal'), destroy() {} };
      };

      const res = html(
        `<main data-error="top"><div data-error="outer"><Portal><div data-error="inner"><p data-fallback><RetryCard></RetryCard></p></div></Portal><p data-fallback>Outer fallback</p></div><p data-fallback>Top fallback</p></main>`,
        {
          Portal,
          RetryCard,
          top,
          outer,
          inner,
          __importedIdentifiers: new Set(['Portal', 'RetryCard']),
        }
      );
      app.prepend(res.el as Node);

      expect(attempt).toBe(4);
      expect(aside.querySelector('strong')?.textContent).toBe('Recovered');
      expect(collectUnhandledSSRRenderCrashes()).toEqual([]);
      (disposeEffect as () => void)();
      res.destroy?.();
      app.remove();
    });
});

describe('an ancestor a held retry reaches through slot ownership', () => {
  for (const target of ['connected', 'attached later'] as const)
    it(`reads the error in its static fallback, target ${target} — JIT`, () => {
      setSSR(true);
      vi.spyOn(console, 'error').mockImplementation(() => {});
      vi.spyOn(console, 'warn').mockImplementation(() => {});

      const top = signal<Error | null>(null);
      const outer = signal<Error | null>(null);
      const inner = signal<Error | null>(new Error('inner'));
      let attempt = 0;
      const RetryCard = () => {
        throw new Error(++attempt === 1 ? 'first failure' : 'second failure');
      };
      const app = document.createElement('div');
      document.body.appendChild(app);
      const outerTarget = document.createElement('aside');
      const innerTarget = document.createElement('aside');
      const OuterReceiver = () => {
        const res = html(
          '<div data-error="outer"><slot></slot><p data-fallback>Outer</p></div>',
          { outer }
        );
        const outerEl = (res.el as ParentNode).firstElementChild as Element;
        const innerEl = outerEl.querySelector(
          '[data-error="inner"]'
        ) as Element;
        if (target === 'connected') app.append(outerTarget, innerTarget);
        outerTarget.append(outerEl);
        innerTarget.append(innerEl);
        bindComponentTags(innerTarget, { RetryCard }, []);
        if (target === 'attached later') app.append(outerTarget, innerTarget);
        return { el: document.createComment('receiver'), destroy() {} };
      };

      const res = html(
        `<main data-error="top"><Forward><OuterReceiver><div data-error="inner"><p data-fallback><RetryCard></RetryCard></p></div></OuterReceiver></Forward><p data-fallback>{{ top()?.message || 'Pending error' }}</p></main>`,
        {
          Forward: () => renderChildren(),
          OuterReceiver,
          RetryCard,
          top,
          inner,
          __importedIdentifiers: new Set([
            'Forward',
            'OuterReceiver',
            'RetryCard',
          ]),
        }
      );
      app.prepend(res.el as Node);

      expect(attempt).toBe(2);
      expect(outer()?.message).toBe('first failure');
      expect(top()?.message).toBe('second failure');
      expect(app.querySelector('main > p')?.textContent).toContain(
        'second failure'
      );
      expect(collectUnhandledSSRRenderCrashes()).toEqual([]);
      res.destroy?.();
      app.remove();
    });
});

describe('a boundary a portal briefly puts inside its own recorded child', () => {
  for (const wrapped of [false, true])
    for (const target of ['connected', 'attached later'] as const)
      it(`does not stop the render${wrapped ? ' when a template wraps both' : ''}, target ${target} — JIT`, () => {
        setSSR(true);
        vi.spyOn(console, 'error').mockImplementation(() => {});
        vi.spyOn(console, 'warn').mockImplementation(() => {});

        const top = signal<Error | null>(null);
        const outer = signal<Error | null>(null);
        const inner = signal<Error | null>(new Error('inner'));
        let attempt = 0;
        const RetryCard = () => {
          if (++attempt < 3) throw new Error(`failure ${attempt}`);
          const el = document.createElement('strong');
          el.textContent = 'Recovered';
          return { el, destroy() {} };
        };
        const app = document.createElement('div');
        document.body.appendChild(app);
        const outerTarget = document.createElement('aside');
        const innerTarget = document.createElement('aside');
        const OuterReceiver = () => {
          const res = html(
            '<div data-error="outer"><slot></slot><p data-fallback>Outer</p></div>',
            { outer }
          );
          const outerEl = (res.el as ParentNode).firstElementChild as Element;
          const innerEl = outerEl.querySelector(
            '[data-error="inner"]'
          ) as Element;
          if (target === 'connected') app.append(outerTarget, innerTarget);
          outerTarget.append(outerEl);
          innerTarget.append(innerEl);
          bindComponentTags(innerTarget, { RetryCard }, []);
          innerEl.append(outerEl);
          if (wrapped)
            html('<Wrap></Wrap>', {
              Wrap: () => ({ el: innerEl, destroy() {} }),
              __importedIdentifiers: new Set(['Wrap']),
            });
          else html('<span>{{ label }}</span>', { label: 'between' });
          innerTarget.append(innerEl);
          outerTarget.append(outerEl);
          bindComponentTags(innerTarget, { RetryCard }, []);
          if (target === 'attached later') app.append(outerTarget, innerTarget);
          return { el: document.createComment('receiver'), destroy() {} };
        };

        const res = html(
          `<main data-error="top"><Forward><OuterReceiver><div data-error="inner"><p data-fallback><RetryCard></RetryCard></p></div></OuterReceiver></Forward><p data-fallback>Top fallback</p></main>`,
          {
            Forward: () => renderChildren(),
            OuterReceiver,
            RetryCard,
            top,
            inner,
            __importedIdentifiers: new Set([
              'Forward',
              'OuterReceiver',
              'RetryCard',
            ]),
          }
        );
        app.prepend(res.el as Node);

        if (wrapped) {
          expect(attempt).toBe(2);
          expect(top()?.message).toBe('failure 2');
        } else {
          expect(attempt).toBe(3);
          expect(innerTarget.querySelector('strong')?.textContent).toBe(
            'Recovered'
          );
        }
        expect(collectUnhandledSSRRenderCrashes()).toEqual([]);
        res.destroy?.();
        app.remove();
      });
});

describe('a retry held while a portal briefly puts a boundary inside its own recorded child', () => {
  for (const target of ['connected', 'attached later'] as const)
    it(`goes to the ancestor once the portal restores its parent, target ${target} — JIT`, () => {
      setSSR(true);
      vi.spyOn(console, 'error').mockImplementation(() => {});
      vi.spyOn(console, 'warn').mockImplementation(() => {});

      const top = signal<Error | null>(null);
      const outer = signal<Error | null>(null);
      const inner = signal<Error | null>(new Error('inner'));
      let attempt = 0;
      const RetryCard = () => {
        throw new Error(`failure ${++attempt}`);
      };
      const app = document.createElement('div');
      document.body.appendChild(app);
      const outerTarget = document.createElement('aside');
      const innerTarget = document.createElement('aside');
      const OuterReceiver = () => {
        const res = html(
          '<div data-error="outer"><slot></slot><p data-fallback>Outer</p></div>',
          { outer }
        );
        const outerEl = (res.el as ParentNode).firstElementChild as Element;
        const innerEl = outerEl.querySelector(
          '[data-error="inner"]'
        ) as Element;
        if (target === 'connected') app.append(outerTarget, innerTarget);
        outerTarget.append(outerEl);
        innerTarget.append(innerEl);
        bindComponentTags(innerTarget, { RetryCard }, []);
        innerEl.append(outerEl);
        html('<Wrap></Wrap>', {
          Wrap: () => ({ el: innerEl, destroy() {} }),
          __importedIdentifiers: new Set(['Wrap']),
        });
        innerTarget.append(innerEl);
        outerTarget.append(outerEl);
        if (target === 'attached later') app.append(outerTarget, innerTarget);
        return { el: document.createComment('receiver'), destroy() {} };
      };

      const res = html(
        `<main data-error="top"><Forward><OuterReceiver><div data-error="inner"><p data-fallback><RetryCard></RetryCard></p></div></OuterReceiver></Forward><p data-fallback>{{ top()?.message || 'Pending' }}</p></main>`,
        {
          Forward: () => renderChildren(),
          OuterReceiver,
          RetryCard,
          top,
          inner,
          __importedIdentifiers: new Set([
            'Forward',
            'OuterReceiver',
            'RetryCard',
          ]),
        }
      );
      app.prepend(res.el as Node);

      expect(attempt).toBe(2);
      expect(top()?.message).toBe('failure 2');
      expect(app.querySelector('main > p')?.textContent).toContain('failure 2');
      expect(collectUnhandledSSRRenderCrashes()).toEqual([]);
      res.destroy?.();
      app.remove();
    });
});

describe('a retry moved out of a fallback while a portal cycles two active boundaries', () => {
  for (const target of ['connected', 'attached later'] as const)
    it(`goes to the ancestor once the portal restores placement, target ${target} — JIT`, () => {
      setSSR(true);
      vi.spyOn(console, 'error').mockImplementation(() => {});
      vi.spyOn(console, 'warn').mockImplementation(() => {});

      const top = signal<Error | null>(null);
      const outer = signal<Error | null>(null);
      const inner = signal<Error | null>(new Error('inner'));
      let attempt = 0;
      const RetryCard = () => {
        throw new Error(`failure ${++attempt}`);
      };
      const app = document.createElement('div');
      document.body.appendChild(app);
      const outerTarget = document.createElement('aside');
      const innerTarget = document.createElement('aside');
      const OuterReceiver = () => {
        const res = html(
          '<div data-error="outer"><slot></slot><p data-fallback>Outer</p></div>',
          { outer }
        );
        const outerEl = (res.el as ParentNode).firstElementChild as Element;
        const innerEl = outerEl.querySelector(
          '[data-error="inner"]'
        ) as Element;
        if (target === 'connected') app.append(outerTarget, innerTarget);
        outerTarget.append(outerEl);
        innerTarget.append(innerEl);
        bindComponentTags(innerTarget, { RetryCard }, []);
        const fb = innerEl.querySelector(':scope > [data-fallback]') as Element;
        const retry = fb.firstElementChild as Element;
        innerEl.append(outerEl, retry);
        html('<Wrap></Wrap>', {
          Wrap: () => ({ el: innerEl, destroy() {} }),
          __importedIdentifiers: new Set(['Wrap']),
        });
        fb.append(retry);
        innerTarget.append(innerEl);
        outerTarget.append(outerEl);
        if (target === 'attached later') app.append(outerTarget, innerTarget);
        return { el: document.createComment('receiver'), destroy() {} };
      };

      const res = html(
        `<main data-error="top"><Forward><OuterReceiver><div data-error="inner"><p data-fallback><RetryCard></RetryCard></p></div></OuterReceiver></Forward><p data-fallback>{{ top()?.message || 'Pending' }}</p></main>`,
        {
          Forward: () => renderChildren(),
          OuterReceiver,
          RetryCard,
          top,
          inner,
          __importedIdentifiers: new Set([
            'Forward',
            'OuterReceiver',
            'RetryCard',
          ]),
        }
      );
      app.prepend(res.el as Node);

      expect(attempt).toBe(2);
      expect(top()?.message).toBe('failure 2');
      expect(app.querySelector('main > p')?.textContent).toContain('failure 2');
      expect(collectUnhandledSSRRenderCrashes()).toEqual([]);
      res.destroy?.();
      app.remove();
    });
});

describe('a retry whose placeholder sits in the fallbacks of two boundaries a portal cycles', () => {
  for (const target of ['connected', 'attached later'] as const)
    it(`does not stop the render, target ${target} — JIT`, () => {
      setSSR(true);
      vi.spyOn(console, 'error').mockImplementation(() => {});
      vi.spyOn(console, 'warn').mockImplementation(() => {});

      const top = signal<Error | null>(null);
      const outer = signal<Error | null>(null);
      const inner = signal<Error | null>(new Error('inner'));
      let attempt = 0;
      const RetryCard = () => {
        throw new Error(`failure ${++attempt}`);
      };
      const app = document.createElement('div');
      document.body.appendChild(app);
      const outerTarget = document.createElement('aside');
      const innerTarget = document.createElement('aside');
      const OuterReceiver = () => {
        const res = html(
          '<div data-error="outer"><slot></slot><p data-fallback>Outer</p></div>',
          { outer }
        );
        const outerEl = (res.el as ParentNode).firstElementChild as Element;
        const innerEl = outerEl.querySelector(
          '[data-error="inner"]'
        ) as Element;
        if (target === 'connected') app.append(outerTarget, innerTarget);
        outerTarget.append(outerEl);
        innerTarget.append(innerEl);
        bindComponentTags(innerTarget, { RetryCard }, []);
        const innerFallback = innerEl.querySelector(
          ':scope > [data-fallback]'
        ) as Element;
        const outerFallback = outerEl.querySelector(
          ':scope > [data-fallback]'
        ) as Element;
        const placeholder = innerFallback.firstElementChild as Element;
        innerFallback.append(outerEl);
        outerFallback.append(placeholder);
        html('<Wrap></Wrap>', {
          Wrap: () => ({ el: innerEl, destroy() {} }),
          __importedIdentifiers: new Set(['Wrap']),
        });
        innerFallback.append(placeholder);
        innerTarget.append(innerEl);
        outerTarget.append(outerEl);
        if (target === 'attached later') app.append(outerTarget, innerTarget);
        return { el: document.createComment('receiver'), destroy() {} };
      };

      const res = html(
        `<main data-error="top"><Forward><OuterReceiver><div data-error="inner"><p data-fallback><RetryCard></RetryCard></p></div></OuterReceiver></Forward><p data-fallback>{{ top()?.message || 'Pending' }}</p></main>`,
        {
          Forward: () => renderChildren(),
          OuterReceiver,
          RetryCard,
          top,
          inner,
          __importedIdentifiers: new Set([
            'Forward',
            'OuterReceiver',
            'RetryCard',
          ]),
        }
      );
      app.prepend(res.el as Node);

      expect(attempt).toBe(2);
      expect(top()?.message).toBe('failure 2');
      expect(collectUnhandledSSRRenderCrashes()).toEqual([]);
      res.destroy?.();
      app.remove();
    });
});

describe('a held retry another delivery moves under a boundary being rendered', () => {
  for (const target of ['connected', 'attached later'] as const)
    it(`reaches that boundary before its static fallback binds, target ${target} — JIT`, () => {
      setSSR(true);
      vi.spyOn(console, 'error').mockImplementation(() => {});
      vi.spyOn(console, 'warn').mockImplementation(() => {});

      const aTop = signal<Error | null>(null);
      const outerA = signal<Error | null>(null);
      const innerA = signal<Error | null>(new Error('inner A'));
      const outerB = signal<Error | null>(null);
      const innerB = signal<Error | null>(new Error('inner B'));
      const c = signal<Error | null>(null);
      const attempts = { A: 0, B: 0 };
      const retry = (name: 'A' | 'B') => () => {
        throw new Error(
          `${++attempts[name] === 1 ? 'first' : 'second'} ${name}`
        );
      };
      const RetryA = retry('A');
      const RetryB = retry('B');
      const app = document.createElement('div');
      document.body.appendChild(app);
      const asideA = document.createElement('aside');
      const stagingB = document.createElement('aside');
      const asideB = document.createElement('aside');
      const attach = () => app.append(asideA, stagingB, asideB);
      let outerBEl: Element | null = null;
      const anchor = document.createElement('b');
      const Anchor = () => ({ el: anchor, destroy() {} });
      const disposeEffect = effect(() => {
        if (aTop() && outerBEl) anchor.parentElement?.prepend(outerBEl);
      });
      const PortalA = () => {
        const content = renderChildren();
        if (target === 'connected') attach();
        asideA.append(content.el as Node);
        bindComponentTags(asideA, { RetryA }, []);
        return { el: document.createComment('portal A'), destroy() {} };
      };
      const ReceiverB = () => {
        const res = html(
          '<div data-error="outerB"><slot></slot><p data-fallback>OB</p></div>',
          { outerB }
        );
        outerBEl = (res.el as ParentNode).firstElementChild as Element;
        const innerEl = outerBEl.querySelector(
          '[data-error="innerB"]'
        ) as Element;
        stagingB.append(outerBEl);
        asideB.append(innerEl);
        bindComponentTags(asideB, { RetryB }, []);
        if (target === 'attached later') attach();
        return { el: document.createComment('receiver B'), destroy() {} };
      };

      const res = html(
        `<main><div data-error="aTop"><div data-error="outerA"><PortalA><div data-error="innerA"><p data-fallback><RetryA></RetryA></p></div></PortalA><p data-fallback>OA</p></div><p data-fallback>ATop</p></div><Forward><ReceiverB><div data-error="innerB"><p data-fallback><RetryB></RetryB></p></div></ReceiverB></Forward><div data-error="c"><i>c ok</i><Anchor></Anchor><p data-fallback>{{ c()?.message || 'Awaiting B' }}</p></div></main>`,
        {
          Forward: () => renderChildren(),
          Anchor,
          PortalA,
          ReceiverB,
          RetryA,
          RetryB,
          aTop,
          outerA,
          innerA,
          innerB,
          c,
          __importedIdentifiers: new Set([
            'Forward',
            'Anchor',
            'PortalA',
            'ReceiverB',
            'RetryA',
            'RetryB',
          ]),
        }
      );
      app.prepend(res.el as Node);

      expect(attempts).toEqual({ A: 2, B: 2 });
      expect(aTop()?.message).toBe('second A');
      expect(c()?.message).toBe('second B');
      expect(app.querySelector('[data-error="c"] > p')?.textContent).toContain(
        'second B'
      );
      (disposeEffect as () => void)();
      res.destroy?.();
      app.remove();
    });
});

describe('a retry an error subscriber creates during a static checkpoint', () => {
  const cases = [
    ['a held retry', 'held'],
    ['an ordinary crash', 'ordinary'],
  ] as const;
  for (const [delivery, kind] of cases)
    for (const target of ['connected', 'attached later'] as const)
      it(`reaches the boundary being rendered before its static fallback binds when ${delivery} makes it, target ${target} — JIT`, () => {
        setSSR(true);
        vi.spyOn(console, 'error').mockImplementation(() => {});
        vi.spyOn(console, 'warn').mockImplementation(() => {});

        const aTop = signal<Error | null>(null);
        const outerA = signal<Error | null>(null);
        const innerA = signal<Error | null>(new Error('inner A'));
        const outerB = signal<Error | null>(null);
        const innerB = signal<Error | null>(new Error('inner B'));
        const c = signal<Error | null>(null);
        const attempts = { A: 0, B: 0 };
        const retry = (name: 'A' | 'B') => () => {
          throw new Error(
            `${++attempts[name] === 1 ? 'first' : 'second'} ${name}`
          );
        };
        const RetryA = retry('A');
        const RetryB = retry('B');
        const Boom = () => {
          throw new Error('a boom');
        };
        const Detached = () =>
          html('<div><Boom></Boom></div>', {
            Boom,
            __importedIdentifiers: new Set(['Boom']),
          });
        const app = document.createElement('div');
        document.body.appendChild(app);
        const asideA = document.createElement('aside');
        const asideB = document.createElement('aside');
        const attach = () => app.append(asideA, asideB);
        if (target === 'connected') attach();
        let rebound = false;
        const disposeEffect = effect(() => {
          if (!aTop() || rebound) return;
          rebound = true;
          bindComponentTags(asideB, { RetryB }, []);
        });
        const PortalA = () => {
          const content = renderChildren();
          asideA.append(content.el as Node);
          bindComponentTags(asideA, { RetryA }, []);
          return { el: document.createComment('portal A'), destroy() {} };
        };
        const ReceiverB = () => {
          const res = html(
            '<div data-error="outerB"><slot></slot><p data-fallback>OB</p></div>',
            { outerB }
          );
          asideB.append(
            (res.el as ParentNode).querySelector(
              '[data-error="innerB"]'
            ) as Element
          );
          if (target === 'attached later') attach();
          return res;
        };
        const a =
          kind === 'held'
            ? '<div data-error="outerA"><PortalA><div data-error="innerA"><p data-fallback><RetryA></RetryA></p></div></PortalA><p data-fallback>OA</p></div>'
            : '<i>a ok</i><Detached></Detached>';

        const res = html(
          `<main><div data-error="aTop">${a}<p data-fallback>ATop</p></div><div data-error="c"><i>c ok</i><Forward><ReceiverB><div data-error="innerB"><p data-fallback><RetryB></RetryB></p></div></ReceiverB></Forward><p data-fallback>{{ c()?.message || 'Awaiting B' }}</p></div></main>`,
          {
            Forward: () => renderChildren(),
            Detached,
            PortalA,
            ReceiverB,
            RetryA,
            RetryB,
            aTop,
            outerA,
            innerA,
            innerB,
            c,
            __importedIdentifiers: new Set([
              'Forward',
              'Detached',
              'PortalA',
              'ReceiverB',
              'RetryA',
              'RetryB',
            ]),
          }
        );
        app.prepend(res.el as Node);
        expect(attempts.B).toBe(2);
        expect(c()?.message).toBe('second B');
        expect(
          app.querySelector('[data-error="c"] > p')?.textContent
        ).toContain('second B');
        expect(collectUnhandledSSRRenderCrashes()).toEqual([]);
        (disposeEffect as () => void)();
        res.destroy?.();
        app.remove();
      });
});

describe('a portaled placeholder that fails twice more before its retries settle', () => {
  for (const guarded of [true, false])
    for (const third of [
      'before the checkpoint',
      "in mid's subscriber",
    ] as const)
      for (const target of ['connected', 'attached later'] as const)
        it(`gives top the third failure before its static fallback binds, ${guarded ? 'an active guard above outer' : 'mid directly above outer'}, third bind ${third}, target ${target} — JIT`, () => {
          setSSR(true);
          vi.spyOn(console, 'error').mockImplementation(() => {});
          vi.spyOn(console, 'warn').mockImplementation(() => {});

          const top = signal<Error | null>(null);
          const mid = signal<Error | null>(null);
          const guard = signal<Error | null>(null);
          const outer = signal<Error | null>(null);
          const inner = signal<Error | null>(new Error('inner'));
          const names = ['first', 'second', 'third', 'fourth'];
          let attempt = 0;
          const RetryCard = () => {
            throw new Error(`${names[attempt++]} failure`);
          };
          const app = document.createElement('div');
          document.body.appendChild(app);
          const aside = document.createElement('aside');
          let rebound = false;
          const disposeEffect = effect(() => {
            if (third !== "in mid's subscriber" || !mid() || rebound) return;
            rebound = true;
            bindComponentTags(aside, { RetryCard }, []);
          });
          const Portal = () => {
            const content = renderChildren();
            if (target === 'connected') app.appendChild(aside);
            aside.append(content.el as Node);
            if (guarded) guard.set(new Error('guard'));
            bindComponentTags(aside, { RetryCard }, []);
            if (third === 'before the checkpoint')
              bindComponentTags(aside, { RetryCard }, []);
            if (target === 'attached later') app.appendChild(aside);
            return { el: document.createComment('portal'), destroy() {} };
          };
          const outerHtml =
            '<div data-error="outer"><Portal><div data-error="inner"><p data-fallback><RetryCard></RetryCard></p></div></Portal><p data-fallback>Outer</p></div>';
          const midContent = guarded
            ? `<div data-error="guard">${outerHtml}<p data-fallback>G</p></div>`
            : outerHtml;

          const res = html(
            `<main data-error="top"><div data-error="mid">${midContent}<p data-fallback>M</p></div><p data-fallback>{{ top()?.message || 'Pending error' }}</p></main>`,
            {
              Portal,
              RetryCard,
              top,
              mid,
              guard,
              outer,
              inner,
              __importedIdentifiers: new Set(['Portal', 'RetryCard']),
            }
          );
          app.prepend(res.el as Node);

          expect(attempt).toBe(3);
          expect(mid()?.message).toBe('second failure');
          expect(top()?.message).toBe('third failure');
          expect(app.querySelector('main > p')?.textContent).toContain(
            'third failure'
          );
          expect(collectUnhandledSSRRenderCrashes()).toEqual([]);
          (disposeEffect as () => void)();
          res.destroy?.();
          app.remove();
        });
});

describe('two binds of a portaled placeholder that throw the same error', () => {
  for (const target of ['connected', 'attached later'] as const)
    it(`both reach their boundaries before the static fallback binds, target ${target} — JIT`, () => {
      setSSR(true);
      vi.spyOn(console, 'error').mockImplementation(() => {});
      vi.spyOn(console, 'warn').mockImplementation(() => {});

      const top = signal<Error | null>(null);
      const mid = signal<Error | null>(null);
      const guard = signal<Error | null>(null);
      const outer = signal<Error | null>(null);
      const inner = signal<Error | null>(new Error('inner'));
      const cached = new Error('cached failure');
      let attempt = 0;
      const RetryCard = () => {
        throw ++attempt === 1 ? new Error('first failure') : cached;
      };
      const app = document.createElement('div');
      document.body.appendChild(app);
      const aside = document.createElement('aside');
      const Portal = () => {
        const content = renderChildren();
        if (target === 'connected') app.appendChild(aside);
        aside.append(content.el as Node);
        guard.set(new Error('guard'));
        bindComponentTags(aside, { RetryCard }, []);
        bindComponentTags(aside, { RetryCard }, []);
        if (target === 'attached later') app.appendChild(aside);
        return { el: document.createComment('portal'), destroy() {} };
      };

      const res = html(
        `<main data-error="top"><div data-error="mid"><div data-error="guard"><div data-error="outer"><Portal><div data-error="inner"><p data-fallback><RetryCard></RetryCard></p></div></Portal><p data-fallback>Outer</p></div><p data-fallback>G</p></div><p data-fallback>M</p></div><p data-fallback>{{ top()?.message || 'Pending error' }}</p></main>`,
        {
          Portal,
          RetryCard,
          top,
          mid,
          guard,
          outer,
          inner,
          __importedIdentifiers: new Set(['Portal', 'RetryCard']),
        }
      );
      app.prepend(res.el as Node);

      expect(attempt).toBe(3);
      expect(mid()).toBe(cached);
      expect(top()).toBe(cached);
      expect(app.querySelector('main > p')?.textContent).toContain(
        'cached failure'
      );
      expect(collectUnhandledSSRRenderCrashes()).toEqual([]);
      res.destroy?.();
      app.remove();
    });
});

describe('a retry held in a portal cycle that another delivery repairs', () => {
  for (const moved of ['its parent', 'a higher ancestor'] as const)
    it(`is settled again in the same static checkpoint once ${moved} moves`, () => {
      setSSR(true);
      const scope = document.createElement('main');
      const boundary = () => {
        const element = document.createElement('section');
        scope.append(element);
        return { element, errorSignal: () => null } as unknown as BoundaryInfo;
      };
      const [x, y, top] = [boundary(), boundary(), boundary()];
      let repaired = false;
      const delivered: string[] = [];
      const queue = () =>
        ((globalThis as Record<string, unknown>).__pithyCoveredCrashes ??=
          []) as unknown[];
      const entry = (
        name: string,
        at: BoundaryInfo,
        settle: (b: BoundaryInfo | null) => boolean
      ) => {
        const el = document.createElement(name);
        scope.append(el);
        const attribution = {};
        const ops = {
          hidden: () => false,
          ownFallback: () => false,
          parent: (b: BoundaryInfo) =>
            b === x
              ? repaired && moved === 'its parent'
                ? top
                : y
              : b === y
                ? repaired && moved === 'a higher ancestor'
                  ? top
                  : x
                : null,
          settle: (
            _el: Element,
            _tag: string,
            _error: Error,
            b: BoundaryInfo | null
          ) => settle(b),
        };
        const error = new Error(name);
        const hold = (b: BoundaryInfo) =>
          queue().push({ el, tag: name, error, boundary: b, attribution, ops });
        hold(at);
        return hold;
      };
      let queuedB = false;
      const holdA = entry('retry-a', x, b => {
        if (b === top) delivered.push('A');
        else holdA(b as BoundaryInfo);
        if (b === x && !queuedB) {
          queuedB = true;
          entry('retry-b', top, () => {
            repaired = true;
            delivered.push('B');
            return true;
          });
        }
        return true;
      });

      let atCheckpoint: string[] = [];
      withinRender(() => {
        resolveAttributedCrashes('render', scope);
        atCheckpoint = [...delivered];
      });

      expect(atCheckpoint).toEqual(['B', 'A']);
      expect(queue()).toEqual([]);
    });
});

describe('a retry deferred by a fallback cycle that another delivery breaks', () => {
  it('is settled in the same static checkpoint', () => {
    setSSR(true);
    const scope = document.createElement('main');
    const boundary = () => {
      const element = document.createElement('section');
      scope.append(element);
      return { element, errorSignal: () => null } as unknown as BoundaryInfo;
    };
    const [inner, outer, top] = [boundary(), boundary(), boundary()];
    let inBoth = true;
    const delivered: string[] = [];
    const queue = () =>
      ((globalThis as Record<string, unknown>).__pithyCoveredCrashes ??=
        []) as unknown[];
    const entry = (name: string, at: BoundaryInfo, settle: () => void) => {
      const el = document.createElement(name);
      scope.append(el);
      queue().push({
        el,
        tag: name,
        error: new Error(name),
        boundary: at,
        attribution: {},
        ops: {
          hidden: () => false,
          ownFallback: (b: BoundaryInfo) =>
            name === 'retry-a' && (b === inner || (inBoth && b === outer)),
          parent: (b: BoundaryInfo) =>
            b === inner ? outer : b === outer ? inner : null,
          settle: () => {
            settle();
            return true;
          },
        },
      });
    };
    entry('retry-a', outer, () => delivered.push('A'));
    entry('retry-b', top, () => {
      inBoth = false;
      delivered.push('B');
    });

    let atCheckpoint: string[] = [];
    withinRender(() => {
      resolveAttributedCrashes('render', scope);
      atCheckpoint = [...delivered];
    });

    expect(atCheckpoint).toEqual(['B', 'A']);
    expect(queue()).toEqual([]);
  });
});

describe('a retry held at an active boundary that another delivery frees', () => {
  it('is settled in the same static checkpoint', () => {
    setSSR(true);
    const scope = document.createElement('main');
    let outerActive = true;
    const boundary = (active: () => boolean) => {
      const element = document.createElement('section');
      scope.append(element);
      return {
        element,
        errorSignal: () => (active() ? new Error('active') : null),
      } as unknown as BoundaryInfo;
    };
    const inner = boundary(() => true);
    const outer = boundary(() => outerActive);
    const top = boundary(() => false);
    const delivered: string[] = [];
    const queue = () =>
      ((globalThis as Record<string, unknown>).__pithyCoveredCrashes ??=
        []) as unknown[];
    const entry = (name: string, at: BoundaryInfo, settle: () => void) => {
      const el = document.createElement(name);
      scope.append(el);
      const failure = {
        el,
        tag: name,
        error: new Error(name),
        boundary: at,
        attribution: {},
        ops: {
          hidden: () => false,
          ownFallback: (b: BoundaryInfo) => name === 'retry-a' && b === inner,
          parent: (b: BoundaryInfo) =>
            b === inner ? outer : b === outer ? inner : null,
          settle: () => {
            settle();
            return true;
          },
        },
      };
      queue().push(failure);
      return failure;
    };
    const a = entry('retry-a', outer, () => {
      if (outerActive) queue().push(a);
      else delivered.push('A');
    });
    entry('retry-b', top, () => {
      outerActive = false;
      delivered.push('B');
    });

    let atCheckpoint: string[] = [];
    withinRender(() => {
      resolveAttributedCrashes('render', scope);
      atCheckpoint = [...delivered];
    });

    expect(atCheckpoint).toEqual(['B', 'A']);
    expect(queue()).toEqual([]);
  });
});

describe('a component crashing in a fallback in a branch of slot content (BUG-214)', () => {
  const cases = {
    'a boundary in a branch a slot projects':
      '<div @error="a"><i>ok</i><aside @fallback><Forward><div @error="b"><Branch><div @error="c"><i>ok</i><aside @fallback><Boom></Boom></aside></div></Branch><p @fallback>B</p></div></Forward></aside></div>',
    'a branch in slot content':
      '<div @error="a"><Card><section @if="on()"><div @error="b"><i>inner</i><div @fallback><Boom></Boom></div></div></section></Card><p @fallback>MF</p></div>',
  };
  for (const [shape, template] of Object.entries(cases))
    for (const ssr of [false, true])
      it(`runs once, ${shape}${ssr ? ' (static)' : ''} — JIT`, () => {
        setSSR(ssr);
        vi.spyOn(console, 'error').mockImplementation(() => {});
        let calls = 0;
        const res = html(template, {
          a: signal(null),
          b: signal(null),
          c: signal(null),
          on: () => true,
          Forward: () => renderChildren(),
          Branch: () =>
            html('<section><i @if="on()"><slot></slot></i></section>', {
              on: () => true,
            }),
          Card: () => html('<article><slot></slot></article>', {}),
          Boom: () => {
            calls++;
            throw new Error('boom');
          },
          __importedIdentifiers: new Set(['Forward', 'Branch', 'Card', 'Boom']),
        });
        document.body.append(res.el as Node);

        expect(calls).toBe(1);
        res.destroy?.();
      });
});

describe('a branch crash while a portal moves a boundary under its own recorded child', () => {
  for (const active of [false, true])
    it(`reaches the boundary above both once they are placed${active ? ', both showing errors' : ''} — JIT`, () => {
      vi.spyOn(console, 'error').mockImplementation(() => {});
      vi.spyOn(console, 'warn').mockImplementation(() => {});
      const top = signal<Error | null>(null);
      const outer = signal<Error | null>(null);
      const inner = signal<Error | null>(null);
      const on = signal(false);
      const res = html(
        '<main @error="top"><Forward><div @error="outer"><Portal><div @error="inner"><p @fallback>inner</p></div></Portal><p @fallback><span @if="on()"><Boom></Boom></span></p></div></Forward><p @fallback>Top</p></main>',
        {
          top,
          outer,
          inner,
          on,
          Forward: () => renderChildren(),
          Portal: () => renderChildren(),
          Boom: () => {
            throw new Error('boom');
          },
          __importedIdentifiers: new Set(['Forward', 'Portal', 'Boom']),
        }
      );
      document.body.append(res.el as Node);
      const o = document.querySelector('[data-error="outer"]') as Element;
      const i = o.querySelector('[data-error="inner"]') as Element;
      if (active) {
        outer.set(new Error('outer'));
        inner.set(new Error('inner'));
      }
      document.body.append(i);
      (active ? i : (i.querySelector('p') as Element)).append(o);
      on.set(true);
      document.body.append(o);

      expect(top()?.message).toBe('boom');
      res.destroy?.();
      i.remove();
      o.remove();
    });
});

describe('a branch crash while portals move three boundaries into a recorded loop', () => {
  for (const active of [false, true])
    it(`reaches the boundary above all three${active ? ', all showing errors' : ''} — JIT`, () => {
      vi.spyOn(console, 'error').mockImplementation(() => {});
      vi.spyOn(console, 'warn').mockImplementation(() => {});
      const top = signal<Error | null>(null);
      const outer = signal<Error | null>(null);
      const middle = signal<Error | null>(null);
      const inner = signal<Error | null>(null);
      const on = signal(false);
      const res = html(
        '<main @error="top"><Forward><div @error="outer"><Portal><div @error="middle"><Portal><div @error="inner"><p @fallback>inner</p></div></Portal><p @fallback>middle</p></div></Portal><p @fallback><span @if="on()"><Boom></Boom></span></p></div></Forward><p @fallback>Top</p></main>',
        {
          top,
          outer,
          middle,
          inner,
          on,
          Forward: () => renderChildren(),
          Portal: () => renderChildren(),
          Boom: () => {
            throw new Error('boom');
          },
          __importedIdentifiers: new Set(['Forward', 'Portal', 'Boom']),
        }
      );
      document.body.append(res.el as Node);
      const o = document.querySelector('[data-error="outer"]') as Element;
      const m = o.querySelector('[data-error="middle"]') as Element;
      const i = m.querySelector('[data-error="inner"]') as Element;
      document.body.append(m, i);
      middle.set(new Error('middle'));
      if (active) {
        outer.set(new Error('outer'));
        inner.set(new Error('inner'));
      }
      (active ? i : (i.querySelector('p') as Element)).append(o);
      on.set(true);

      expect(top()?.message).toBe('boom');
      res.destroy?.();
      i.remove();
      m.remove();
    });
});

describe('a branch crash while a portal moves a wrapped boundary under its own recorded child', () => {
  for (const active of [false, true])
    it(`reaches the boundary above both once they are placed${active ? ', both showing errors' : ''} — JIT`, () => {
      vi.spyOn(console, 'error').mockImplementation(() => {});
      vi.spyOn(console, 'warn').mockImplementation(() => {});
      const top = signal<Error | null>(null);
      const outer = signal<Error | null>(null);
      const inner = signal<Error | null>(null);
      const on = signal(false);
      const res = html(
        '<main @error="top"><Forward><article><div @error="outer"><Forward><div @error="inner"><p @fallback>inner</p></div></Forward><p @fallback><span @if="on()"><Boom></Boom></span></p></div></article></Forward><p @fallback>Top</p></main>',
        {
          top,
          outer,
          inner,
          on,
          Forward: () => renderChildren(),
          Boom: () => {
            throw new Error('boom');
          },
          __importedIdentifiers: new Set(['Forward', 'Boom']),
        }
      );
      document.body.append(res.el as Node);
      const o = document.querySelector('[data-error="outer"]') as Element;
      const i = o.querySelector('[data-error="inner"]') as Element;
      if (active) {
        outer.set(new Error('outer'));
        inner.set(new Error('inner'));
      }
      document.body.append(i);
      (active ? i : (i.querySelector('p') as Element)).append(o);
      on.set(true);
      document.body.append(o);

      expect(top()?.message).toBe('boom');
      res.destroy?.();
      i.remove();
      o.remove();
    });
});

describe('a branch crash while a portal moves a wrapped boundary out of a fallback', () => {
  it('passes the boundary whose fallback held the wrapper — JIT', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const above = signal<Error | null>(null);
    const top = signal<Error | null>(null);
    const outer = signal<Error | null>(null);
    const inner = signal<Error | null>(null);
    const on = signal(false);
    const res = html(
      '<main @error="above"><section @error="top"><i>healthy</i><aside @fallback><Forward><article><div @error="outer"><Forward><div @error="inner"><p @fallback>inner</p></div></Forward><p @fallback><span @if="on()"><Boom></Boom></span></p></div></article></Forward></aside></section><p @fallback>Above</p></main>',
      {
        above,
        top,
        outer,
        inner,
        on,
        Forward: () => renderChildren(),
        Boom: () => {
          throw new Error('boom');
        },
        __importedIdentifiers: new Set(['Forward', 'Boom']),
      }
    );
    document.body.append(res.el as Node);
    const o = document.querySelector('[data-error="outer"]') as Element;
    const i = o.querySelector('[data-error="inner"]') as Element;
    document.body.append(i);
    (i.querySelector('p') as Element).append(o);
    on.set(true);

    expect(above()?.message).toBe('boom');
    expect(top()).toBeNull();
    res.destroy?.();
    i.remove();
  });
});

describe('a branch crash under a slot receiver whose recorded child a portal moved below it', () => {
  it('reaches the receiver the DOM places it in — JIT', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const top = signal<Error | null>(null);
    const outer = signal<Error | null>(null);
    const middle = signal<Error | null>(null);
    const inner = signal<Error | null>(null);
    const on = signal(false);
    const res = html(
      '<main @error="top"><Forward><div @error="outer"><Receiver><div @error="inner"><p @fallback><span @if="on()"><Boom></Boom></span></p></div></Receiver><p @fallback>outer</p></div></Forward><p @fallback>Top</p></main>',
      {
        top,
        outer,
        inner,
        on,
        Forward: () => renderChildren(),
        Receiver: () =>
          html(
            '<div @error="middle"><slot></slot><p @fallback>middle</p></div>',
            {
              middle,
            }
          ),
        Boom: () => {
          throw new Error('boom');
        },
        __importedIdentifiers: new Set(['Forward', 'Receiver', 'Boom']),
      }
    );
    document.body.append(res.el as Node);
    const o = document.querySelector('[data-error="outer"]') as Element;
    const m = o.querySelector('[data-error="middle"]') as Element;
    const i = m.querySelector('[data-error="inner"]') as Element;
    (document.querySelector('main') as Element).append(m);
    document.body.append(i);
    i.append(o);
    on.set(true);

    expect(middle()?.message).toBe('boom');
    expect(top()).toBeNull();
    res.destroy?.();
    i.remove();
  });
});

describe('a branch crash under two slot receivers whose recorded child a portal moved below them', () => {
  it('reaches the nearer receiver the DOM places it in — JIT', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const top = signal<Error | null>(null);
    const outer = signal<Error | null>(null);
    const middle = signal<Error | null>(null);
    const near = signal<Error | null>(null);
    const inner = signal<Error | null>(null);
    const on = signal(false);
    const res = html(
      '<main @error="top"><Forward><div @error="outer"><Receiver><NearReceiver><div @error="inner"><p @fallback><span @if="on()"><Boom></Boom></span></p></div></NearReceiver></Receiver><p @fallback>outer</p></div></Forward><p @fallback>Top</p></main>',
      {
        top,
        outer,
        inner,
        on,
        Forward: () => renderChildren(),
        Receiver: () =>
          html(
            '<div @error="middle"><slot></slot><p @fallback>middle</p></div>',
            {
              middle,
            }
          ),
        NearReceiver: () =>
          html('<div @error="near"><slot></slot><p @fallback>near</p></div>', {
            near,
          }),
        Boom: () => {
          throw new Error('boom');
        },
        __importedIdentifiers: new Set([
          'Forward',
          'Receiver',
          'NearReceiver',
          'Boom',
        ]),
      }
    );
    document.body.append(res.el as Node);
    const o = document.querySelector('[data-error="outer"]') as Element;
    const m = o.querySelector('[data-error="middle"]') as Element;
    const n = m.querySelector('[data-error="near"]') as Element;
    const i = m.querySelector('[data-error="inner"]') as Element;
    (document.querySelector('main') as Element).append(m);
    document.body.append(n, i);
    i.append(o);
    on.set(true);

    expect(near()?.message).toBe('boom');
    expect(middle()).toBeNull();
    expect(top()).toBeNull();
    res.destroy?.();
    n.remove();
    i.remove();
  });
});

describe('a branch crash whose receiver leads into a cycle a portal made above it', () => {
  it('stays with the receiver — JIT', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const top = signal<Error | null>(null);
    const a = signal<Error | null>(null);
    const b = signal<Error | null>(null);
    const c = signal<Error | null>(null);
    const d = signal<Error | null>(null);
    const on = signal(false);
    const res = html(
      '<main @error="top"><Forward><Receiver><div @error="b"><Forward><div @error="c"><Forward><div @error="d"><p @fallback>D</p></div></Forward><p @fallback>C</p></div></Forward><p @fallback><span @if="on()"><Boom></Boom></span></p></div></Receiver></Forward><aside>healthy</aside><p @fallback>Top</p></main>',
      {
        top,
        b,
        c,
        d,
        on,
        Forward: () => renderChildren(),
        Receiver: () =>
          html('<div @error="a"><slot></slot><p @fallback>A</p></div>', { a }),
        Boom: () => {
          throw new Error('boom');
        },
        __importedIdentifiers: new Set(['Forward', 'Receiver', 'Boom']),
      }
    );
    document.body.append(res.el as Node);
    const [A, B, C, D] = ['a', 'b', 'c', 'd'].map(
      k => document.querySelector(`[data-error="${k}"]`) as Element
    );
    document.body.append(B, C, D);
    C.append(A);
    D.append(C);
    b.set(new Error('inner'));
    on.set(true);

    expect(a()?.message).toBe('boom');
    expect(top()).toBeNull();
    res.destroy?.();
    D.remove();
  });
});

describe('a branch crash while portals move five boundaries into crossing recorded loops', () => {
  it('reaches the boundary above all five — JIT', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const top = signal<Error | null>(null);
    const errs = [1, 2, 3, 4, 5].map(() => signal<Error | null>(null));
    const on = signal(false);
    let tpl = '';
    for (let k = 5; k > 0; k--) {
      const fb = k === 5 ? '<span @if="on()"><Boom></Boom></span>' : String(k);
      tpl = `<Forward><div @error="b${k}">${tpl}<p @fallback>${fb}</p></div></Forward>`;
    }
    const res = html(`<main @error="top">${tpl}<p @fallback>Top</p></main>`, {
      top,
      b1: errs[0],
      b2: errs[1],
      b3: errs[2],
      b4: errs[3],
      b5: errs[4],
      on,
      Forward: () => renderChildren(),
      Boom: () => {
        throw new Error('boom');
      },
      __importedIdentifiers: new Set(['Forward', 'Boom']),
    });
    document.body.append(res.el as Node);
    const [a, b, c, d, e] = [1, 2, 3, 4, 5].map(
      k => document.querySelector(`[data-error="b${k}"]`) as Element
    );
    document.body.append(a, b, c, d, e);
    errs.forEach((err, k) => err.set(new Error(`b${k + 1}`)));
    d.append(a);
    c.append(b);
    e.append(d);
    on.set(true);

    expect(top()?.message).toBe('boom');
    res.destroy?.();
    [a, b, c, d, e].forEach(el => el.remove());
  });
});
