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
import { __applyBindings } from '../src/runtime/applyBindings';
import {
  registerBoundary,
  boundaryForElement,
  withBranchBoundary,
} from '../src/compile/binds/bindErrorBoundary';
import {
  collectUnhandledSSRRenderCrashes,
  deferCrash,
  resetSSRRenderCrashes,
  withinRender,
} from '../src/compile/ssrCrashes';
import type { CompDesc } from '../src/runtime/bindings/types';
import { isRenderableComponentEl } from '../src/compile/componentResult';
import { Window } from 'happy-dom';
import { signal } from '@pithyjs/signals';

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
