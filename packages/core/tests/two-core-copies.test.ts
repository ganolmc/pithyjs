import { afterEach, describe, expect, it, vi } from 'vitest';
import { parseFragment } from 'parse5';

type Core = typeof import('../src');
type Signals = typeof import('@pithyjs/signals');

// An app and a package can resolve two physical copies of core; per-render
// state they must agree on lives on `pithyGlobals()`.
async function loadCopy(): Promise<{ core: Core; signals: Signals }> {
  vi.resetModules();
  const [core, signals, parser] = await Promise.all([
    import('../src'),
    import('@pithyjs/signals'),
    import('../src/compile/parseHtml'),
  ]);
  parser.setParseFragment(parseFragment);
  return { core, signals };
}

describe('two physical copies of core', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    document.body.replaceChildren();
  });

  // Review of #520: copy B did not see copy A's open branch, so it did not
  // mark a failed child, and copy A rendered it again (BUG-161, BUG-090).
  it("renders a child that failed in the other copy's branch once", async () => {
    const a = await loadCopy();
    const b = await loadCopy();
    expect(a.core.html).not.toBe(b.core.html);
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    let calls = 0;
    let destroyed = 0;
    const Flaky = () => {
      if (calls++ === 0) return {};
      return {
        el: document.createElement('strong'),
        destroy: () => destroyed++,
      };
    };
    const Wrapper = () =>
      b.core.html('<div><Flaky /></div>', {
        Flaky,
        __importedIdentifiers: new Set(['Flaky']),
      } as Record<string, unknown>);
    const on = a.signals.signal(true);
    const res = a.core.html('<div><Wrapper @if="on()" /></div>', {
      Wrapper,
      Flaky,
      on,
      __importedIdentifiers: new Set(['Wrapper', 'Flaky']),
    } as Record<string, unknown>);
    const host = document.createElement('div');
    host.appendChild(res.el as Node);
    document.body.appendChild(host);

    expect(calls).toBe(1);
    expect(host.querySelector('strong')).toBeNull();
    expect(
      warn.mock.calls.filter(c =>
        String(c[0]).includes('Invalid render result')
      )
    ).toHaveLength(1);
    on.set(false);
    expect(host.querySelector('flaky, strong')).toBeNull();
    expect(destroyed).toBe(0);
  });

  for (const target of ['connected', 'attached later'] as const)
    it(`finishes a static retry pass the other copy drains, target ${target}`, async () => {
      const a = await loadCopy();
      const b = await loadCopy();
      const g = globalThis as Record<string, unknown>;
      const previous = g.__PITHY_SSR__;
      g.__PITHY_SSR__ = true;
      vi.spyOn(console, 'error').mockImplementation(() => {});
      vi.spyOn(console, 'warn').mockImplementation(() => {});
      try {
        a.core.resetSSRRenderCrashes();
        const { html, renderChildren, bindComponentTags } = a.core;
        const { signal } = a.signals;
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
          b.core.html('<Wrap></Wrap>', {
            Wrap: () => ({ el: innerEl, destroy() {} }),
            __importedIdentifiers: new Set(['Wrap']),
          } as Record<string, unknown>);
          innerTarget.append(innerEl);
          outerTarget.append(outerEl);
          bindComponentTags(innerTarget, { RetryCard }, []);
          if (target === 'attached later') app.append(outerTarget, innerTarget);
          return { el: document.createComment('receiver'), destroy() {} };
        };

        const res = html(
          '<main data-error="top"><Forward><OuterReceiver><div data-error="inner"><p data-fallback><RetryCard></RetryCard></p></div></OuterReceiver></Forward><p data-fallback>Top fallback</p></main>',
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
          } as Record<string, unknown>
        );
        app.prepend(res.el as Node);

        expect(attempt).toBe(2);
        expect(top()?.message).toBe('failure 2');
        expect(a.core.collectUnhandledSSRRenderCrashes()).toEqual([]);
      } finally {
        if (previous === undefined) delete g.__PITHY_SSR__;
        else g.__PITHY_SSR__ = previous;
        a.core.resetSSRRenderCrashes();
      }
    }, 15_000);
});
