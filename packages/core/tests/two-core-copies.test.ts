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
});
