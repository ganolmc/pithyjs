import {
  describe,
  it,
  expect,
  vi,
  beforeEach,
  afterEach,
  beforeAll,
  type MockInstance,
} from 'vitest';
import {
  CodeBlock,
  type CodeBlockProps,
} from '../src/atoms/content/code-block/CodeBlock';

// ---------------------------------------------------------------------------
// Mock shiki. Highlighting runs only where a test makes the block intersect.
// ---------------------------------------------------------------------------
import { createHighlighter } from 'shiki';

vi.mock('shiki', () => ({
  createHighlighter: vi.fn().mockRejectedValue(new Error('no shiki in tests')),
}));

/* ------------------------------------------------------------------ */
/*  Clipboard mock                                                      */
/* ------------------------------------------------------------------ */

let writeText: MockInstance;

function mockClipboard() {
  writeText = vi.fn().mockResolvedValue(undefined);
  Object.defineProperty(navigator, 'clipboard', {
    value: { writeText },
    configurable: true,
    writable: true,
  });
}

/**
 * Flush the clipboard Promise and all resulting synchronous signal/effect updates.
 * Two ticks needed:
 *   1. Resolve the Promise.resolve() from the clipboard mock
 *   2. Execute the .then() callback (sets the signal; effects fire synchronously)
 */
async function flushClipboard(): Promise<void> {
  await Promise.resolve();
  await Promise.resolve();
}

/* ------------------------------------------------------------------ */
/*  Helpers                                                            */
/* ------------------------------------------------------------------ */

const destroyers: Array<() => void> = [];

function render(props: CodeBlockProps) {
  const container = document.createElement('div');
  const result = CodeBlock(props);
  container.appendChild(result.el);
  document.body.appendChild(container);
  destroyers.push(result.destroy);
  return { ...result, container };
}

function getCodeEl(container: HTMLElement): HTMLElement {
  const pre = container.querySelector('pre');
  if (!pre) throw new Error('No <pre> found');
  return pre;
}

function getCopyBtn(container: HTMLElement): HTMLButtonElement | null {
  return container.querySelector<HTMLButtonElement>('[aria-label="Copy code"]');
}

function getCopyPromptBtn(container: HTMLElement): HTMLButtonElement | null {
  return container.querySelector<HTMLButtonElement>(
    '[aria-label="Copy as AI prompt"]'
  );
}

/* ------------------------------------------------------------------ */
/*  Setup / teardown                                                    */
/* ------------------------------------------------------------------ */

/* ------------------------------------------------------------------ */
/*  IntersectionObserver fake                                          */
/* ------------------------------------------------------------------ */

// happy-dom's observer never fires. This one fires on `intersect(el)`, or on
// `observe()` itself while `autoIntersect` is set.
let autoIntersect = false;
const observers: FakeObserver[] = [];
class FakeObserver {
  targets = new Set<Node>();
  constructor(
    readonly callback: IntersectionObserverCallback,
    readonly options?: IntersectionObserverInit
  ) {
    observers.push(this);
  }
  observe(target: Element) {
    this.targets.add(target);
    if (autoIntersect) queueMicrotask(() => intersect(target));
  }
  unobserve(target: Element) {
    this.targets.delete(target);
  }
  disconnect() {
    this.targets.clear();
  }
  takeRecords() {
    return [];
  }
}
function intersect(target: Node, isIntersecting = true) {
  for (const o of observers) {
    if (!o.targets.has(target)) continue;
    o.callback(
      [{ target, isIntersecting } as unknown as IntersectionObserverEntry],
      o as unknown as IntersectionObserver
    );
  }
}
const realObserver = globalThis.IntersectionObserver;

beforeEach(() => {
  observers.length = 0;
  autoIntersect = false;
  globalThis.IntersectionObserver =
    FakeObserver as unknown as typeof IntersectionObserver;
  document.body.innerHTML = '';
  destroyers.length = 0;
  (globalThis as any).__pithyComponentContext = undefined;
  (globalThis as any).__getComponentContext = undefined;
  mockClipboard();
  vi.useFakeTimers();
});

afterEach(() => {
  destroyers.forEach(d => d());
  destroyers.length = 0;
  document.body.innerHTML = '';
  (globalThis as any).__pithyComponentContext = undefined;
  (globalThis as any).__getComponentContext = undefined;
  vi.useRealTimers();
  vi.clearAllMocks();
  globalThis.IntersectionObserver = realObserver;
});

/* ------------------------------------------------------------------ */
/*  Tests                                                              */
/* ------------------------------------------------------------------ */

describe('<CodeBlock> Docs Component', () => {
  // ================================================================
  // Synchronous render — plaintext fallback
  // ================================================================
  describe('synchronous render', () => {
    // @codex:example pithy.ui-kit.code-block
    it('renders escaped code inside <pre><code> immediately', () => {
      const code = 'const x = "<div>&";\nconsole.log(x);';
      const { container } = render({ code });
      const pre = getCodeEl(container);
      // Escaped HTML entities must be present
      expect(pre.innerHTML).toContain('&lt;div&gt;&amp;');
    });

    it('renders empty code string without error', () => {
      const { container } = render({ code: '' });
      const pre = getCodeEl(container);
      expect(pre).toBeTruthy();
    });

    it('renders with unknown lang without error', () => {
      const { container } = render({
        code: 'hello',
        lang: 'brainfuck-esoteric',
      });
      expect(container.querySelector('pre')).toBeTruthy();
    });
  });

  // ================================================================
  // Language label
  // ================================================================
  describe('language label', () => {
    it('shows the lang in the header when no filename is given', () => {
      const { container } = render({ code: 'x', lang: 'typescript' });
      expect(container.textContent).toContain('typescript');
    });

    it('shows filename in the header when filename is given', () => {
      const { container } = render({
        code: 'x',
        lang: 'ts',
        filename: 'main.ts',
      });
      expect(container.textContent).toContain('main.ts');
    });

    it('does NOT use a raw <span> for the label — uses Text component', () => {
      const { container } = render({ code: 'x', lang: 'js' });
      // Text component renders with .ui-text class
      const label = container.querySelector('.ui-code-block-header .ui-text');
      expect(label).toBeTruthy();
    });
  });

  // ================================================================
  // Copy button
  // ================================================================
  describe('copy button', () => {
    it('renders a copy button composed from Button (no raw <button>)', () => {
      const { container } = render({ code: 'x', showCopy: true });
      // Must use .ui-button class from Button component
      const btn = container.querySelector('.ui-button');
      expect(btn).toBeTruthy();
      // Must NOT be a bare <button> without ui-button class
      const bareBtns = Array.from(container.querySelectorAll('button')).filter(
        b => !b.classList.contains('ui-button')
      );
      expect(bareBtns).toHaveLength(0);
    });

    it('calls navigator.clipboard.writeText with raw code on click', () => {
      const code = 'console.log("hello")';
      const { container } = render({ code });
      const btn = getCopyBtn(container);
      expect(btn).toBeTruthy();
      btn!.click();
      // writeText is called synchronously in onClick
      expect(writeText).toHaveBeenCalledWith(code);
    });

    it('calls onCopied after a copy of the code that worked, and only then', async () => {
      const onCopied = vi.fn();
      const { container, destroy } = render({ code: 'x', onCopied });
      const [copy, prompt] = container.querySelectorAll('button');
      writeText.mockRejectedValueOnce(new Error('denied'));
      copy.click();
      await flushClipboard();
      await flushClipboard();
      prompt.click();
      await flushClipboard();
      expect(onCopied).not.toHaveBeenCalled();

      copy.click();
      await flushClipboard();
      expect(onCopied).toHaveBeenCalledTimes(1);

      copy.click();
      destroy();
      await flushClipboard();
      expect(onCopied).toHaveBeenCalledTimes(1);
    });

    it('leaves no timer when onCopied destroys the block', async () => {
      vi.useFakeTimers();
      try {
        const block: ReturnType<typeof render> = render({
          code: 'x',
          onCopied: () => block.destroy(),
        });
        const before = vi.getTimerCount();
        getCopyBtn(block.container)!.click();
        await flushClipboard();
        expect(vi.getTimerCount()).toBe(before);
      } finally {
        vi.useRealTimers();
      }
    });

    it('has given its feedback by the time onCopied runs', async () => {
      let label: string | null | undefined;
      const { container } = render({
        code: 'x',
        onCopied: () => {
          label = container.querySelector('button')?.getAttribute('aria-label');
        },
      });
      getCopyBtn(container)!.click();
      await flushClipboard();
      expect(label).toBe('Copied to clipboard');
    });

    it('hides copy button when showCopy=false', () => {
      const { container } = render({
        code: 'x',
        showCopy: false,
        showCopyAsPrompt: false,
      });
      const btns = container.querySelectorAll('.ui-button');
      expect(btns.length).toBe(0);
    });
  });

  // ================================================================
  // Copy as AI prompt button
  // ================================================================
  describe('copy as AI prompt button', () => {
    it('calls clipboard.writeText with wrapped prompt', () => {
      const code = 'const x = 1;';
      const lang = 'js';
      const promptPrefix = 'Explain this code:';
      const { container } = render({
        code,
        lang,
        promptPrefix,
        showCopyAsPrompt: true,
      });
      const btn = getCopyPromptBtn(container);
      expect(btn).toBeTruthy();
      btn!.click();
      const expected = `${promptPrefix}\n\n\`\`\`${lang}\n${code}\n\`\`\``;
      expect(writeText).toHaveBeenCalledWith(expected);
    });

    it('uses default promptPrefix when not specified', () => {
      const code = 'foo()';
      const lang = 'ts';
      const { container } = render({ code, lang, showCopyAsPrompt: true });
      const btn = getCopyPromptBtn(container);
      btn!.click();
      expect(writeText).toHaveBeenCalledWith(
        expect.stringContaining('Explain this code:')
      );
    });
  });

  // ================================================================
  // Transient copied state
  // ================================================================
  describe('defensive prop handling', () => {
    it('renders instead of throwing when code is missing', () => {
      // The studio renderer forwards block.props verbatim, so a block inserted
      // without a code value must not take down the render.
      expect(() => render({} as unknown as CodeBlockProps)).not.toThrow();
    });

    it('falls back to the language label when filename is an empty string', () => {
      // An unfilled site-builder field arrives as '' — `??` would keep it and
      // render a blank label.
      const { container } = render({
        code: 'x',
        lang: 'typescript',
        filename: '',
      });
      const label = container.querySelector('.ui-code-block-label');
      expect(label?.textContent).toBe('typescript');
    });
  });

  describe('transient copied state', () => {
    it('copy button aria-label changes to "Copied to clipboard" after click', async () => {
      const { container } = render({ code: 'x' });
      const btn = getCopyBtn(container);
      btn!.click();
      // Confirmation reflects the real clipboard result, so it lands once the
      // write resolves rather than optimistically on click.
      await flushClipboard();
      expect(btn!.getAttribute('aria-label')).toBe('Copied to clipboard');
      // Fast-forward past the 2000ms reset timer
      vi.advanceTimersByTime(2500);
      expect(btn!.getAttribute('aria-label')).toBe('Copy code');
    });

    it('copy-as-prompt button aria-label changes after click', async () => {
      const { container } = render({ code: 'x', showCopyAsPrompt: true });
      const btn = getCopyPromptBtn(container);
      btn!.click();
      await flushClipboard();
      expect(btn!.getAttribute('aria-label')).toBe('Copied as AI prompt');
      vi.advanceTimersByTime(2500);
      expect(btn!.getAttribute('aria-label')).toBe('Copy as AI prompt');
    });
  });

  // ================================================================
  // highlightLines parsing
  // ================================================================
  describe('highlightLines parsing (unit)', () => {
    it('accepts empty highlightLines', () => {
      expect(() => render({ code: 'x', highlightLines: '' })).not.toThrow();
    });

    it('accepts single line "1"', () => {
      expect(() => render({ code: 'x', highlightLines: '1' })).not.toThrow();
    });

    it('accepts range "3-5"', () => {
      expect(() => render({ code: 'x', highlightLines: '3-5' })).not.toThrow();
    });

    it('accepts composite "1,3-5"', () => {
      expect(() =>
        render({ code: 'x', highlightLines: '1,3-5' })
      ).not.toThrow();
    });

    it('accepts out-of-range line numbers gracefully', () => {
      expect(() => render({ code: 'x', highlightLines: '999' })).not.toThrow();
    });

    it('accepts undefined highlightLines', () => {
      expect(() =>
        render({ code: 'x', highlightLines: undefined })
      ).not.toThrow();
    });
  });

  // ================================================================
  // Destroy / cleanup
  // ================================================================
  describe('destroy()', () => {
    it('clears the DOM on destroy', () => {
      const { el, destroy } = render({ code: 'x' });
      // Remove from destroyers so we can test manually
      const idx = destroyers.indexOf(destroy);
      if (idx !== -1) destroyers.splice(idx, 1);
      destroy();
      expect((el as HTMLElement).children.length).toBe(0);
    });

    it('clears pending copy-reset timer on destroy', async () => {
      const clearTimeoutSpy = vi.spyOn(globalThis, 'clearTimeout');
      const { container, destroy } = render({ code: 'x' });
      const idx = destroyers.indexOf(destroy);
      if (idx !== -1) destroyers.splice(idx, 1);
      getCopyBtn(container)!.click();
      // Flush the clipboard promise so the setTimeout gets scheduled
      await flushClipboard();
      // Timer is now pending — destroy must clear it
      destroy();
      expect(clearTimeoutSpy).toHaveBeenCalled();
    });

    it('does not throw if destroy is called before async highlight resolves', () => {
      const { destroy } = render({ code: 'const x = 1;', lang: 'ts' });
      const idx = destroyers.indexOf(destroy);
      if (idx !== -1) destroyers.splice(idx, 1);
      expect(() => destroy()).not.toThrow();
    });
  });

  // ================================================================
  // aria-live region
  // ================================================================
  describe('aria-live announcement', () => {
    it('has a .ui-code-block-live aria-live="polite" region', () => {
      const { container } = render({ code: 'x' });
      // Use the specific class to avoid matching Button's internal loading liveSpan
      const live = container.querySelector(
        '.ui-code-block-live[aria-live="polite"]'
      );
      expect(live).toBeTruthy();
    });

    it('announces "Copied" after copy click', async () => {
      const { container } = render({ code: 'x' });
      const btn = getCopyBtn(container);
      btn!.click();
      await flushClipboard();
      // Query the CodeBlock's own live region, not Button's internal loading liveSpan
      const live = container.querySelector(
        '.ui-code-block-live[aria-live="polite"]'
      );
      expect(live?.textContent).toContain('Copied');
    });

    it('announces failure instead of success when the clipboard is unavailable', async () => {
      // http:// origins and older browsers expose no navigator.clipboard at all
      const originalClipboard = navigator.clipboard;
      Object.defineProperty(navigator, 'clipboard', {
        value: undefined,
        configurable: true,
        writable: true,
      });

      try {
        const { container } = render({ code: 'x' });
        const btn = getCopyBtn(container);
        btn!.click();
        await flushClipboard();

        const live = container.querySelector(
          '.ui-code-block-live[aria-live="polite"]'
        );
        // Must NOT claim success when nothing was written
        expect(live?.textContent).not.toContain('Copied to clipboard!');
        expect(live?.textContent).toContain('unavailable');
        expect(btn!.getAttribute('aria-label')).toBe('Copy code');
      } finally {
        Object.defineProperty(navigator, 'clipboard', {
          value: originalClipboard,
          configurable: true,
          writable: true,
        });
      }
    });

    it('reverts and announces failure when the clipboard write rejects', async () => {
      writeText.mockRejectedValueOnce(new Error('denied'));

      const { container } = render({ code: 'x' });
      const btn = getCopyBtn(container);
      btn!.click();
      await flushClipboard();

      const live = container.querySelector(
        '.ui-code-block-live[aria-live="polite"]'
      );
      expect(live?.textContent).toContain('unavailable');
      expect(btn!.getAttribute('aria-label')).toBe('Copy code');
    });
  });

  // ================================================================
  // Data attribute
  // ================================================================
  describe('data-lang attribute', () => {
    it('sets data-lang on the root element', () => {
      const { el } = render({ code: 'x', lang: 'rust' });
      expect((el as HTMLElement).getAttribute('data-lang')).toBe('rust');
    });
  });

  // ================================================================
  // ariaLabel
  // ================================================================
  describe('ariaLabel prop', () => {
    it('forwards ariaLabel as aria-label on root element', () => {
      const { el } = render({ code: 'x', ariaLabel: 'Sample code block' });
      expect((el as HTMLElement).getAttribute('aria-label')).toBe(
        'Sample code block'
      );
    });
  });
});

let highlighter: { loadLanguage: MockInstance; codeToHtml: unknown };
// ONE stub for the whole file: `getHighlighter()` memoises its promise at
// module scope, so a per-test highlighter would be built once and every later
// test would record into a closure nobody reads.
const calls: Array<{ lang: string; code: string; marked: number[] }> = [];

beforeAll(() => {
  highlighter = {
    loadLanguage: vi.fn().mockResolvedValue(undefined),
    codeToHtml: (
      code: string,
      opts: {
        lang: string;
        transformers?: Array<{
          line?: (node: Record<string, unknown>, index: number) => void;
        }>;
      }
    ) => {
      // Run the line transformer the way Shiki would, so a test can see WHICH
      // of this half's own line numbers were marked.
      const marked: number[] = [];
      const transform = opts.transformers?.[0];
      code.split('\n').forEach((_, i) => {
        const node = { properties: {} as Record<string, unknown> };
        transform?.line?.(node, i + 1);
        if ('data-highlighted' in node.properties) marked.push(i + 1);
      });
      calls.push({ lang: opts.lang, code, marked });
      const lines = code
        .split('\n')
        .map(l => `<span class="line" data-lang="${opts.lang}">${l}</span>`)
        .join('');
      return `<pre class="shiki"><code>${lines}</code></pre>`;
    },
  };
  (createHighlighter as unknown as MockInstance).mockResolvedValue(highlighter);
});

describe('CodeBlock preambleLang', () => {
  beforeEach(() => {
    calls.length = 0;
    autoIntersect = true;
  });

  const MIXED = "const q = signal('');\n\n<p>{{ q() }}</p>";

  it('highlights each half with its own grammar', async () => {
    const { el } = CodeBlock({ code: MIXED, lang: 'html', preambleLang: 'ts' });
    document.body.appendChild(el);
    await vi.waitFor(() => expect(calls.length).toBe(2));

    expect(calls.map(c => c.lang)).toEqual(['ts', 'html']);
    expect(calls[0]!.code).toBe("const q = signal('');");
    expect(calls[1]!.code).toBe('<p>{{ q() }}</p>');
  });

  it('merges both halves into ONE pre, so the panel keeps one tab stop', async () => {
    const { el } = CodeBlock({ code: MIXED, lang: 'html', preambleLang: 'ts' });
    document.body.appendChild(el);
    await vi.waitFor(() =>
      expect(el.querySelectorAll('pre.shiki').length).toBe(1)
    );

    const langs = [...el.querySelectorAll('.line')].map(l =>
      l.getAttribute('data-lang')
    );
    // The blank line the split consumed sits between them, carrying no grammar.
    expect(langs).toEqual(['ts', null, 'html']);
  });

  it('does NOT split when no preamble grammar is given', async () => {
    const { el } = CodeBlock({ code: MIXED, lang: 'html' });
    document.body.appendChild(el);
    await vi.waitFor(() => expect(calls.length).toBe(1));

    expect(calls[0]!.lang).toBe('html');
    expect(calls[0]!.code).toBe(MIXED);
  });

  it('splits on a CRLF blank line too', async () => {
    const { el } = CodeBlock({
      code: 'const q = 1;\r\n\r\n<p>x</p>',
      lang: 'html',
      preambleLang: 'ts',
    });
    document.body.appendChild(el);
    await vi.waitFor(() => expect(calls.length).toBe(2));

    expect(calls.map(c => c.lang)).toEqual(['ts', 'html']);
    expect(calls[1]!.code).toBe('<p>x</p>');
  });

  it('splits at the FIRST blank line, not the last', async () => {
    // Documented, not accidental: a blank line inside the preamble hands the
    // remainder to `lang`.
    const { el } = CodeBlock({
      code: 'const a = 1;\n\nconst b = 2;\n\n<p>x</p>',
      lang: 'html',
      preambleLang: 'ts',
    });
    document.body.appendChild(el);
    await vi.waitFor(() => expect(calls.length).toBe(2));

    expect(calls[0]!.code).toBe('const a = 1;');
    expect(calls[1]!.code).toBe('const b = 2;\n\n<p>x</p>');
  });

  it('keeps highlightLines numbering continuous across the split', async () => {
    // The second half's own line 1 is not the block's line 1, so its
    // transformer gets an offset. Nothing asserted it until now.
    const { el } = CodeBlock({
      code: 'const a = 1;\nconst b = 2;\n\n<p>x</p>\n<p>y</p>',
      lang: 'html',
      preambleLang: 'ts',
      // Block lines: 1,2 preamble / 3 blank / 4,5 markup.
      //
      // `1,5` and NOT `2,5`: with `2,5` the markup half's own line 2 matches
      // block line 2 by coincidence, so a zeroed offset marks the same line and
      // the assertion passes either way. Verified by zeroing it — `2,5` stays
      // green, `1,5` goes red.
      highlightLines: '1,5',
    });
    document.body.appendChild(el);
    await vi.waitFor(() => expect(calls.length).toBe(2));

    // Block line 1 is the preamble's own line 1; block line 5 is the markup's
    // own line 2, reachable only through the offset.
    expect(calls[0]!.marked, 'preamble half').toEqual([1]);
    expect(
      calls[1]!.marked,
      'markup half — the line offset is not applied'
    ).toEqual([2]);
  });

  it('does NOT split a sample with no blank line', async () => {
    const { el } = CodeBlock({
      code: 'const a = 1;',
      lang: 'html',
      preambleLang: 'ts',
    });
    document.body.appendChild(el);
    await vi.waitFor(() => expect(calls.length).toBe(1));

    expect(calls[0]!.lang).toBe('html');
  });

  it('makes the pre-highlight fallback focusable, because it scrolls', () => {
    // `.ui-code-block-pre` carries `overflow-inline: auto` + `white-space: pre`
    // (`code-block.scss:88`), so a long line scrolls. A scroll container no
    // keyboard can reach hides the end of that line from anyone without a mouse
    // — WCAG 2.1.1, and axe's `scrollable-region-focusable`.
    //
    // Shiki's own output ships `tabindex="0"`, so this gap existed ONLY while
    // the synchronous fallback was still on screen. It surfaced on a docs page
    // under load, where highlighting had not finished when axe ran, and never
    // in isolation — the fallback is normally replaced too quickly to catch.
    const { el, destroy } = CodeBlock({ code: 'const x = 1;', lang: 'ts' });
    const pre = el.querySelector<HTMLElement>('.ui-code-block-pre');

    expect(pre, 'the synchronous fallback is gone').not.toBeNull();
    expect(
      pre!.tabIndex,
      'the fallback scrolls but no keyboard can reach it'
    ).toBe(0);

    destroy();
  });
});

describe('CodeBlock highlights only when visible', () => {
  beforeEach(() => {
    calls.length = 0;
  });

  // Long enough for an ungated highlight to have called loadLanguage.
  const settle = async () => {
    await vi.dynamicImportSettled();
    for (let i = 0; i < 10; i++) await Promise.resolve();
  };

  it('loads no grammar until the block intersects', async () => {
    const { el } = CodeBlock({ code: 'const x = 1;', lang: 'ts' });
    document.body.appendChild(el);
    await settle();
    expect(highlighter.loadLanguage).not.toHaveBeenCalled();

    intersect(el);
    await vi.waitFor(() =>
      expect(el.querySelector('pre.shiki')).not.toBeNull()
    );
    expect(highlighter.loadLanguage).toHaveBeenCalledWith('ts');
  });

  it('ignores an entry that is not intersecting', async () => {
    const { el } = CodeBlock({ code: 'const x = 1;', lang: 'ts' });
    document.body.appendChild(el);
    intersect(el, false);
    await settle();
    expect(highlighter.loadLanguage).not.toHaveBeenCalled();
  });

  it('highlights once, however often it intersects', async () => {
    const { el } = CodeBlock({ code: 'const x = 1;', lang: 'ts' });
    document.body.appendChild(el);
    intersect(el);
    intersect(el);
    await vi.waitFor(() => expect(calls.length).toBe(1));
    await settle();
    expect(calls.length).toBe(1);
  });

  it('stops observing on destroy', async () => {
    const { el, destroy } = CodeBlock({ code: 'const x = 1;', lang: 'ts' });
    document.body.appendChild(el);
    expect(observers.some(o => o.targets.has(el))).toBe(true);
    destroy();
    // Checked before intersect(): the gate disconnects itself on a hit.
    expect(observers.some(o => o.targets.has(el))).toBe(false);
  });

  it('highlights at once in a static render', async () => {
    const g = globalThis as Record<string, unknown>;
    const previous = g.__PITHY_SSR__;
    g.__PITHY_SSR__ = true;
    try {
      const { el } = CodeBlock({ code: 'const x = 1;', lang: 'ts' });
      await vi.waitFor(() =>
        expect(el.querySelector('pre.shiki')).not.toBeNull()
      );
      expect(observers).toHaveLength(0);
    } finally {
      if (previous === undefined) delete g.__PITHY_SSR__;
      else g.__PITHY_SSR__ = previous;
    }
  });

  it('highlights at once without IntersectionObserver', async () => {
    (globalThis as Record<string, unknown>).IntersectionObserver = undefined;
    const { el } = CodeBlock({ code: 'const x = 1;', lang: 'ts' });
    await vi.waitFor(() =>
      expect(el.querySelector('pre.shiki')).not.toBeNull()
    );
  });
});

describe('CodeBlock keeps the reader in place when highlighting lands', () => {
  beforeEach(() => {
    calls.length = 0;
  });

  it('keeps the same <pre>, and focus on it', async () => {
    const { el } = CodeBlock({ code: 'const x = 1;', lang: 'ts' });
    document.body.appendChild(el);
    const pre = el.querySelector('pre')!;
    pre.focus();
    intersect(el);
    await vi.waitFor(() => expect(pre.classList.contains('shiki')).toBe(true));

    expect(el.querySelector('pre')).toBe(pre);
    expect(el.querySelectorAll('pre')).toHaveLength(1);
    expect(document.activeElement).toBe(pre);
    // Shiki's attributes replace the fallback's, as the old swap did.
    expect(pre.classList.contains('ui-code-block-pre')).toBe(false);
    expect(pre.querySelector('.line')).not.toBeNull();
  });

  it('waits while text inside the block is selected', async () => {
    const { el } = CodeBlock({ code: 'const x = 1;', lang: 'ts' });
    document.body.appendChild(el);
    const pre = el.querySelector('pre')!;
    document.getSelection()!.selectAllChildren(pre);
    intersect(el);
    await vi.waitFor(() => expect(calls.length).toBe(1));
    await vi.dynamicImportSettled();
    expect(pre.classList.contains('shiki')).toBe(false);
    expect(document.getSelection()!.toString()).toBe('const x = 1;');

    document.getSelection()!.removeAllRanges();
    document.dispatchEvent(new Event('selectionchange'));
    expect(pre.classList.contains('shiki')).toBe(true);
  });

  it('waits while a press inside the block is held', async () => {
    const { el } = CodeBlock({ code: 'const x = 1;', lang: 'ts' });
    document.body.appendChild(el);
    const pre = el.querySelector('pre')!;
    pre.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    intersect(el);
    await vi.waitFor(() => expect(calls.length).toBe(1));
    await vi.dynamicImportSettled();
    expect(pre.classList.contains('shiki')).toBe(false);

    document.dispatchEvent(new Event('pointerup'));
    expect(pre.classList.contains('shiki')).toBe(true);
  });

  it('lands on the release of a press made while waiting', async () => {
    const { el } = CodeBlock({ code: 'const x = 1;', lang: 'ts' });
    document.body.appendChild(el);
    const pre = el.querySelector('pre')!;
    document.getSelection()!.selectAllChildren(pre);
    intersect(el);
    await vi.waitFor(() => expect(calls.length).toBe(1));
    await vi.dynamicImportSettled();

    pre.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    document.getSelection()!.removeAllRanges();
    document.dispatchEvent(new Event('selectionchange'));
    expect(pre.classList.contains('shiki')).toBe(false);
    document.dispatchEvent(new Event('pointerup'));
    expect(pre.classList.contains('shiki')).toBe(true);
  });

  it('does not wait for a press released before the highlight', async () => {
    const { el } = CodeBlock({ code: 'const x = 1;', lang: 'ts' });
    document.body.appendChild(el);
    const pre = el.querySelector('pre')!;
    pre.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    document.dispatchEvent(new Event('pointercancel'));
    intersect(el);
    await vi.waitFor(() => expect(pre.classList.contains('shiki')).toBe(true));
  });

  it('does not wait for a selection outside the block', async () => {
    const other = document.createElement('p');
    other.textContent = 'elsewhere';
    document.body.appendChild(other);
    document.getSelection()!.selectAllChildren(other);
    const { el } = CodeBlock({ code: 'const x = 1;', lang: 'ts' });
    document.body.appendChild(el);
    intersect(el);
    await vi.waitFor(() =>
      expect(el.querySelector('pre')!.classList.contains('shiki')).toBe(true)
    );
  });

  it('drops a pending update on destroy', async () => {
    const { el, destroy } = CodeBlock({ code: 'const x = 1;', lang: 'ts' });
    document.body.appendChild(el);
    const pre = el.querySelector('pre')!;
    document.getSelection()!.selectAllChildren(pre);
    intersect(el);
    await vi.waitFor(() => expect(calls.length).toBe(1));
    await vi.dynamicImportSettled();
    destroy();
    document.getSelection()!.removeAllRanges();
    document.dispatchEvent(new Event('selectionchange'));
    expect(pre.classList.contains('shiki')).toBe(false);
  });
});
