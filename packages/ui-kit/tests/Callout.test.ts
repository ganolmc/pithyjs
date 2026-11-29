// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { axe } from 'vitest-axe';
import type { PithyNode } from '@pithyjs/compiler';
import {
  Callout,
  type CalloutTone,
  type CalloutSize,
} from '../src/atoms/content/callout/Callout';

const destroyers: Array<() => void> = [];

function render(props: Parameters<typeof Callout>[0]) {
  const container = document.createElement('div');
  const result = Callout(props);
  container.appendChild(result.el);
  document.body.appendChild(container);
  destroyers.push(result.destroy);
  return { ...result, container };
}

const calloutEl = (c: HTMLElement) =>
  c.querySelector<HTMLElement>('.ui-callout')!;
const toneLabel = (c: HTMLElement) =>
  c.querySelector<HTMLElement>('.ui-callout-tone');
const titleEl = (c: HTMLElement) =>
  c.querySelector<HTMLElement>('.ui-callout-title');
const bodyEl = (c: HTMLElement) =>
  c.querySelector<HTMLElement>('.ui-callout-body')!;
const iconEl = (c: HTMLElement) => c.querySelector<HTMLElement>('.ui-icon');

const TONE_ICON: Record<CalloutTone, string> = {
  info: 'info',
  tip: 'tip',
  warning: 'alert',
  danger: 'octagon-alert',
};

const TONE_LABEL: Record<CalloutTone, string> = {
  info: 'Information:',
  tip: 'Tip:',
  warning: 'Warning:',
  danger: 'Danger:',
};

const TONES: CalloutTone[] = ['info', 'tip', 'warning', 'danger'];

beforeEach(() => {
  document.body.innerHTML = '';
  destroyers.length = 0;
  (globalThis as any).__pithyComponentContext = undefined;
});

afterEach(() => {
  destroyers.forEach(d => d());
  destroyers.length = 0;
  document.body.innerHTML = '';
  (globalThis as any).__pithyComponentContext = undefined;
});

describe('<Callout> — structure & ARIA', () => {
  // @codex:example pithy.ui-kit.callout
  it('renders a role=note container defaulting to the info tone', () => {
    const { container } = render({ content: 'Heads up.' });
    const el = calloutEl(container);
    expect(el).toBeTruthy();
    expect(el.getAttribute('role')).toBe('note');
    expect(el.getAttribute('data-tone')).toBe('info');
  });

  it('mounts the body content', () => {
    const { container } = render({ content: 'Body text here.' });
    expect(bodyEl(container).textContent).toBe('Body text here.');
  });

  it('sets aria-label when provided', () => {
    const { container } = render({
      content: 'x',
      ariaLabel: 'Deprecation note',
    });
    expect(calloutEl(container).getAttribute('aria-label')).toBe(
      'Deprecation note'
    );
  });

  it('omits aria-label when not provided', () => {
    const { container } = render({ content: 'x' });
    expect(calloutEl(container).hasAttribute('aria-label')).toBe(false);
  });

  it('trims the aria-label', () => {
    const { container } = render({ content: 'x', ariaLabel: '  Note  ' });
    expect(calloutEl(container).getAttribute('aria-label')).toBe('Note');
  });

  it('ignores a whitespace-only aria-label (no empty accessible name)', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { container } = render({ content: 'x', ariaLabel: '   ' });
    expect(calloutEl(container).hasAttribute('aria-label')).toBe(false);
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });
});

describe('<Callout> — tones', () => {
  for (const tone of TONES) {
    it(`renders data-tone="${tone}" with the default "${TONE_ICON[tone]}" icon`, () => {
      const { container } = render({ content: 'x', tone });
      expect(calloutEl(container).getAttribute('data-tone')).toBe(tone);
      expect(iconEl(container)?.getAttribute('data-icon')).toBe(
        TONE_ICON[tone]
      );
    });

    it(`renders the visually-hidden "${TONE_LABEL[tone]}" tone label for ${tone}`, () => {
      const { container } = render({ content: 'x', tone });
      expect(toneLabel(container)?.textContent).toBe(TONE_LABEL[tone]);
    });
  }

  it('honours the deprecated `warn` alias instead of degrading to info', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    // Persisted site-builder documents still carry tone: "warn". It must keep
    // its caution semantics (amber + triangle + "Warning:"), not silently
    // render as a blue info callout.
    // No cast — the prop type accepts the deprecated alias, so this also guards
    // against DeprecatedCalloutTone being dropped from the signature.
    const { container } = render({ content: 'x', tone: 'warn' });
    expect(calloutEl(container).getAttribute('data-tone')).toBe('warning');
    expect(iconEl(container)?.getAttribute('data-icon')).toBe('alert');
    expect(toneLabel(container)?.textContent).toBe('Warning:');
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('deprecated'));
    warn.mockRestore();
  });

  it('marks the tone icon decorative (aria-hidden)', () => {
    const { container } = render({ content: 'x', tone: 'warning' });
    expect(iconEl(container)?.getAttribute('aria-hidden')).toBe('true');
  });

  it('anchors the icon inside a tone chip', () => {
    const { container } = render({ content: 'x', tone: 'info' });
    const chip = calloutEl(container).querySelector('.ui-callout-chip');
    expect(chip).toBeTruthy();
    // The icon lives in the chip, not directly on the callout root.
    expect(chip?.querySelector('.ui-icon')).toBe(iconEl(container));
  });
});

describe('<Callout> — icon override', () => {
  it('uses the icon prop instead of the tone default', () => {
    const { container } = render({ content: 'x', tone: 'info', icon: 'copy' });
    expect(iconEl(container)?.getAttribute('data-icon')).toBe('copy');
  });

  it('falls back to the tone glyph for a whitespace-only icon', () => {
    // A whitespace override is truthy but Icon trims it away, leaving an empty
    // chip and silently losing the tone's shape cue (WCAG 1.4.1).
    const { container } = render({ content: 'x', tone: 'danger', icon: '  ' });
    expect(iconEl(container)?.getAttribute('data-icon')).toBe('octagon-alert');
    expect(iconEl(container)?.querySelector('svg')).not.toBeNull();
  });
});

describe('<Callout> — projected children', () => {
  // Callout takes its body from `content`. If the ambient child context is left
  // live, the first inner component to call renderChildren() (Icon) adopts the
  // nodes — dropping the tone glyph and duplicating them into the dismiss button.
  // `__childAstNodes` is a PithyNode[] AST (compiled via compileNodes), not DOM —
  // seed the same minimal node shape the Card/Accordion suites use.
  let nodeId = 0;
  const nid = (p: string) => `${p}-${++nodeId}`;
  const textNode = (textContent: string): PithyNode => ({
    type: 'text',
    textContent,
    nodeId: nid('t'),
  });
  const elNode = (
    tagName: string,
    attrs: Record<string, string> = {},
    children: PithyNode[] = []
  ): PithyNode =>
    ({
      type: 'element',
      tagName,
      nodeId: nid(tagName),
      attrs,
      children,
    }) as PithyNode;

  const withChildContext = <T>(fn: () => T): T => {
    const g = globalThis as Record<string, unknown>;
    const prev = g.__pithyComponentContext;
    nodeId = 0;
    g.__pithyComponentContext = {
      __childAstNodes: [elNode('span', {}, [textNode('LEAKED')])],
    };
    try {
      return fn();
    } finally {
      g.__pithyComponentContext = prev;
    }
  };

  it('does not leak projected children into the icon or dismiss button', () => {
    const { el } = withChildContext(() =>
      Callout({ content: 'Body from prop', tone: 'info', dismissible: true })
    );
    document.body.appendChild(el);
    destroyers.push(() => el.remove());

    expect(el.textContent).not.toContain('LEAKED');
    // The tone glyph must survive — Icon skips sprite resolution when it thinks
    // it has children.
    const icon = el.querySelector('.ui-icon');
    expect(icon?.getAttribute('data-icon')).toBe('info');
    expect(icon?.querySelector('svg')).not.toBeNull();
  });

  it('clears the child context so it cannot bleed into later components', () => {
    const g = globalThis as Record<string, unknown>;
    const { el } = withChildContext(() => {
      const result = Callout({ content: 'x' });
      // Consumed by Callout, not left live for whatever renders next.
      expect(g.__pithyComponentContext).toBeUndefined();
      return result;
    });
    document.body.appendChild(el);
    destroyers.push(() => el.remove());
  });

  // REGRESSION: the guard used to fire on `__pithyComponentContext` alone.
  // bindComponentsTags keeps that context live for the WHOLE of every
  // componentFn(props) call, so a parent that composes a callout imperatively
  // had its own context consumed and CLEARED here — emptying its `<slot>` and
  // dropping its html() scope. Only an actual payload is addressed to this call.
  it('leaves a childless ambient component context untouched', () => {
    const g = globalThis as Record<string, unknown>;
    const parentCtx = { __childAstNodes: [], someScopeValue: 42 };
    const prev = g.__pithyComponentContext;
    g.__pithyComponentContext = parentCtx;
    try {
      const { el } = Callout({ content: 'Composed imperatively.' });
      document.body.appendChild(el);
      destroyers.push(() => el.remove());
      expect(g.__pithyComponentContext).toBe(parentCtx);
    } finally {
      g.__pithyComponentContext = prev;
    }
  });
});

describe('<Callout> — title', () => {
  it('renders the title as a bold line', () => {
    const { container } = render({ content: 'x', title: 'Watch out' });
    const t = titleEl(container);
    expect(t).toBeTruthy();
    expect(t?.textContent).toBe('Watch out');
    expect(t?.tagName).toBe('STRONG');
  });

  it('renders no title element when title is omitted', () => {
    const { container } = render({ content: 'x' });
    expect(titleEl(container)).toBeNull();
  });

  it('adds the titled modifier only when a title is present', () => {
    const titled = render({ content: 'x', title: 'Heads up' });
    expect(
      calloutEl(titled.container).classList.contains('ui-callout-titled')
    ).toBe(true);
    const untitled = render({ content: 'x' });
    expect(
      calloutEl(untitled.container).classList.contains('ui-callout-titled')
    ).toBe(false);
  });

  it('treats the title as literal text, not HTML or interpolation', () => {
    const { container } = render({
      content: 'x',
      title: '<b>bold</b> {{name}}',
    });
    const t = titleEl(container)!;
    expect(t.querySelector('b')).toBeNull();
    expect(t.textContent).toBe('<b>bold</b> {{name}}');
  });
});

describe('<Callout> — content union', () => {
  it('inserts string content as text, not HTML', () => {
    const { container } = render({ content: '<b>not bold</b>' });
    const body = bodyEl(container);
    expect(body.querySelector('b')).toBeNull();
    expect(body.textContent).toBe('<b>not bold</b>');
  });

  it('appends a Node as-is', () => {
    const node = document.createElement('p');
    node.textContent = 'a node';
    const { container } = render({ content: node });
    expect(bodyEl(container).querySelector('p')?.textContent).toBe('a node');
  });

  it('mounts a { el, destroy } component and chains its destroy', () => {
    let destroyed = false;
    const inner = document.createElement('p');
    inner.textContent = 'component body';
    const { el, destroy } = Callout({
      content: { el: inner, destroy: () => (destroyed = true) },
    });
    document.body.appendChild(el);
    expect(el.querySelector('p')?.textContent).toBe('component body');
    destroy();
    expect(destroyed).toBe(true);
  });
});

describe('<Callout> — size', () => {
  it('defaults to data-size="md"', () => {
    const { container } = render({ content: 'x' });
    expect(calloutEl(container).getAttribute('data-size')).toBe('md');
  });

  it('size="sm" sets data-size="sm" and a smaller icon', () => {
    const { container } = render({ content: 'x', size: 'sm' });
    expect(calloutEl(container).getAttribute('data-size')).toBe('sm');
    expect(iconEl(container)?.classList.contains('u-icon-sm')).toBe(true);
  });

  it('warns and falls back to "md" on an invalid size', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { container } = render({
      content: 'x',
      size: 'huge' as unknown as CalloutSize,
    });
    expect(calloutEl(container).getAttribute('data-size')).toBe('md');
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });
});

describe('<Callout> — dismissible', () => {
  const dismissBtn = (c: HTMLElement) =>
    calloutEl(c).querySelector<HTMLButtonElement>(
      'button[aria-label="Dismiss"]'
    );

  it('renders no dismiss button by default', () => {
    const { container } = render({ content: 'x' });
    expect(dismissBtn(container)).toBeNull();
  });

  it('renders a labelled dismiss button when dismissible', () => {
    const { container } = render({ content: 'x', dismissible: true });
    expect(dismissBtn(container)).toBeTruthy();
  });

  it('removes the callout and fires onDismiss when clicked', () => {
    let dismissed = false;
    const { el, container } = render({
      content: 'x',
      dismissible: true,
      onDismiss: () => (dismissed = true),
    });
    dismissBtn(container)!.click();
    expect(dismissed).toBe(true);
    expect(el.isConnected).toBe(false);
  });

  it('tears down chained content destroyers on dismiss', () => {
    let destroyed = false;
    const inner = document.createElement('p');
    const result = Callout({
      content: { el: inner, destroy: () => (destroyed = true) },
      dismissible: true,
    });
    document.body.appendChild(result.el);
    destroyers.push(result.destroy);
    result.el
      .querySelector<HTMLButtonElement>('button[aria-label="Dismiss"]')!
      .click();
    expect(destroyed).toBe(true);
    // destroy() after a dismiss is a safe no-op (does not double-run destroyers).
    expect(() => result.destroy()).not.toThrow();
  });

  it('still tears down and removes when onDismiss throws', () => {
    const err = vi.spyOn(console, 'error').mockImplementation(() => {});
    let destroyed = false;
    const inner = document.createElement('p');
    const result = Callout({
      content: { el: inner, destroy: () => (destroyed = true) },
      dismissible: true,
      onDismiss: () => {
        throw new Error('boom');
      },
    });
    document.body.appendChild(result.el);
    destroyers.push(result.destroy);
    const btn = result.el.querySelector<HTMLButtonElement>(
      'button[aria-label="Dismiss"]'
    )!;
    // A throwing onDismiss must not escape the click or strand cleanup.
    expect(() => btn.click()).not.toThrow();
    expect(destroyed).toBe(true);
    expect(result.el.isConnected).toBe(false);
    err.mockRestore();
  });
});

// jsdom reports zero layout height, so `dismiss()` short-circuits to the instant
// path and the entire ~50-line animated branch (finish/transitionend/exitTimeout/
// gap absorption) is never executed by the specs above. These stub a non-zero
// height plus matchMedia → { matches: false } so the real path runs.
describe('<Callout> — animated dismiss path', () => {
  let rectSpy: ReturnType<typeof vi.spyOn>;

  const HEIGHT = 80;

  beforeEach(() => {
    vi.useFakeTimers();
    rectSpy = vi
      .spyOn(HTMLElement.prototype, 'getBoundingClientRect')
      .mockReturnValue({ height: HEIGHT, width: 200 } as DOMRect);
    vi.stubGlobal(
      'matchMedia',
      vi
        .fn()
        .mockReturnValue({ matches: false }) as unknown as typeof matchMedia
    );
    // jsdom has no rAF scheduling under fake timers — run the callback inline so
    // the collapse styles are applied deterministically.
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
      cb(0);
      return 0;
    });
  });

  afterEach(() => {
    rectSpy.mockRestore();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  const mountIn = (
    parentStyle: Partial<CSSStyleDeclaration>,
    props: Parameters<typeof Callout>[0],
    siblings = 0
  ) => {
    const parent = document.createElement('div');
    Object.assign(parent.style, parentStyle);
    document.body.appendChild(parent);
    const result = Callout(props);
    parent.appendChild(result.el);
    for (let i = 0; i < siblings; i++) {
      parent.appendChild(document.createElement('div'));
    }
    destroyers.push(result.destroy);
    return { parent, ...result };
  };

  const clickDismiss = (el: HTMLElement) =>
    el
      .querySelector<HTMLButtonElement>('button[aria-label="Dismiss"]')!
      .click();

  it('takes the animated path and completes via the safety timer', () => {
    let dismissed = false;
    const { el } = mountIn(
      { display: 'flex', flexDirection: 'column' },
      { content: 'x', dismissible: true, onDismiss: () => (dismissed = true) },
      1
    );
    clickDismiss(el);
    // Still present mid-animation — this is the branch the old specs skipped.
    expect(el.classList.contains('ui-callout-dismissing')).toBe(true);
    expect(el.isConnected).toBe(true);
    expect(el.style.blockSize).toBe('0px');
    expect(el.style.opacity).toBe('0');
    expect(dismissed).toBe(false);

    vi.advanceTimersByTime(1000);
    expect(dismissed).toBe(true);
    expect(el.isConnected).toBe(false);
  });

  it('completes via transitionend on the opacity property', () => {
    const { el } = mountIn(
      { display: 'flex', flexDirection: 'column' },
      { content: 'x', dismissible: true },
      1
    );
    clickDismiss(el);
    el.dispatchEvent(
      new TransitionEvent('transitionend', { propertyName: 'opacity' })
    );
    expect(el.isConnected).toBe(false);
  });

  it('destroy() during the exit removes the node instead of orphaning it', () => {
    let dismissed = false;
    const { el } = mountIn(
      { display: 'flex', flexDirection: 'column' },
      { content: 'x', dismissible: true, onDismiss: () => (dismissed = true) },
      1
    );
    clickDismiss(el);
    expect(el.isConnected).toBe(true);
    // Parent teardown mid-animation must not strand a zero-height node that
    // keeps its layout slot (and negative gap margin) forever.
    destroyers.pop()!();
    expect(el.isConnected).toBe(false);
    expect(dismissed).toBe(true);
    // The pending safety timer must not resurrect anything.
    expect(() => vi.advanceTimersByTime(1000)).not.toThrow();
  });

  it('absorbs the gap on the block axis for a column container', () => {
    const { el } = mountIn(
      { display: 'flex', flexDirection: 'column', rowGap: '16px' },
      { content: 'x', dismissible: true },
      1
    );
    clickDismiss(el);
    expect(el.style.marginBlockEnd).toBe('-16px');
    expect(el.style.marginInlineEnd).toBe('');
  });

  it('absorbs the gap on the inline axis for a row container', () => {
    const { el } = mountIn(
      { display: 'flex', flexDirection: 'row', columnGap: '16px' },
      { content: 'x', dismissible: true },
      1
    );
    // A row container spaces items with column-gap — compensating on the block
    // axis would offset the item vertically and leave the real gap uncollapsed.
    expect(el.style.marginBlockStart).toBe('');
    expect(el.style.marginBlockEnd).toBe('');
    clickDismiss(el);
    expect(el.style.marginInlineEnd).toBe('-16px');
  });

  it('applies no gap margin for a sole child', () => {
    const { el } = mountIn(
      { display: 'flex', flexDirection: 'column', rowGap: '16px' },
      { content: 'x', dismissible: true }
      // no siblings — removing it removes no gap
    );
    clickDismiss(el);
    expect(el.style.marginBlockStart).toBe('');
    expect(el.style.marginBlockEnd).toBe('');
  });

  it('moves focus off the callout before removing it', () => {
    const after = document.createElement('button');
    const { el, parent } = mountIn(
      { display: 'flex', flexDirection: 'column' },
      { content: 'x', dismissible: true },
      0
    );
    parent.appendChild(after);
    const btn = el.querySelector<HTMLButtonElement>(
      'button[aria-label="Dismiss"]'
    )!;
    btn.focus();
    expect(document.activeElement).toBe(btn);
    btn.click();
    vi.advanceTimersByTime(1000);
    // Focus must not fall back to <body> (WCAG 2.4.3) — the next Tab would
    // otherwise restart from the top of the page.
    expect(document.activeElement).not.toBe(document.body);
    expect(document.activeElement).toBe(after);
  });
});

describe('<Callout> — destroy contract', () => {
  it('empties the DOM on destroy()', () => {
    const { el, destroy } = render({ content: 'x', title: 'T' });
    expect(el.childNodes.length).toBeGreaterThan(0);
    destroy();
    expect(el.childNodes.length).toBe(0);
  });

  it('is idempotent — content destroyers run at most once', () => {
    let destroyCount = 0;
    const inner = document.createElement('p');
    const { el, destroy } = Callout({
      content: { el: inner, destroy: () => (destroyCount += 1) },
    });
    document.body.appendChild(el);
    destroy();
    destroy();
    expect(destroyCount).toBe(1);
  });
});

describe('<Callout> — a11y (axe)', () => {
  // @codex:example pithy.ui-kit.callout
  it('has no violations (default info)', async () => {
    const { container } = render({ content: 'An informational message.' });
    expect(await axe(container)).toHaveNoViolations();
  });

  it('has no violations across all tones with a title', async () => {
    for (const tone of TONES) {
      document.body.innerHTML = '';
      const { container } = render({
        content: 'Message body for the callout.',
        tone,
        title: 'Heads up',
      });
      expect(await axe(container)).toHaveNoViolations();
    }
  });

  it('has no violations with a component body containing a focusable link and an overridden icon', async () => {
    const bodyEl = document.createElement('p');
    bodyEl.textContent = 'See the ';
    const link = document.createElement('a');
    link.href = 'https://example.com';
    link.textContent = 'migration guide';
    bodyEl.appendChild(link);
    const { container } = render({
      tone: 'danger',
      icon: 'alert',
      title: 'Breaking change',
      content: { el: bodyEl, destroy: () => {} },
    });
    expect(await axe(container)).toHaveNoViolations();
  });

  it('has no violations for a compact, dismissible callout', async () => {
    const { container } = render({
      tone: 'tip',
      size: 'sm',
      title: 'Build published',
      content: 'Your site is live.',
      dismissible: true,
    });
    expect(await axe(container)).toHaveNoViolations();
  });
});
