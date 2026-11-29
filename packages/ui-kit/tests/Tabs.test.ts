// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { axe } from 'vitest-axe';
import {
  Tabs,
  resetTabsIdCounter,
  type TabItem,
} from '../src/atoms/content/tabs/Tabs';

const destroyers: Array<() => void> = [];

function render(props: Parameters<typeof Tabs>[0]) {
  const container = document.createElement('div');
  const result = Tabs(props);
  container.appendChild(result.el);
  document.body.appendChild(container);
  destroyers.push(result.destroy);
  return { ...result, container };
}

const sampleItems: TabItem[] = [
  { id: 'one', label: 'One', content: 'First panel' },
  { id: 'two', label: 'Two', content: 'Second panel' },
  { id: 'three', label: 'Three', content: 'Third panel' },
];

const tabs = (c: HTMLElement) =>
  Array.from(c.querySelectorAll<HTMLButtonElement>('[role="tab"]'));
const panels = (c: HTMLElement) =>
  Array.from(c.querySelectorAll<HTMLElement>('[role="tabpanel"]'));
const selectedTab = (c: HTMLElement) =>
  c.querySelector<HTMLButtonElement>('[role="tab"][aria-selected="true"]');

function key(el: Element, key: string) {
  el.dispatchEvent(
    new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })
  );
}

beforeEach(() => {
  document.body.innerHTML = '';
  destroyers.length = 0;
  resetTabsIdCounter();
  (globalThis as any).__pithyComponentContext = undefined;
});

afterEach(() => {
  destroyers.forEach(d => d());
  destroyers.length = 0;
  document.body.innerHTML = '';
  (globalThis as any).__pithyComponentContext = undefined;
});

describe('<Tabs> — structure & ARIA', () => {
  it('renders a tablist of tabs over tabpanels', () => {
    const { container } = render({ items: sampleItems, ariaLabel: 'Sample' });
    expect(container.querySelector('.ui-tabs')).toBeTruthy();
    const list = container.querySelector('[role="tablist"]');
    expect(list?.getAttribute('aria-label')).toBe('Sample');
    expect(list?.getAttribute('aria-orientation')).toBe('horizontal');
    expect(tabs(container)).toHaveLength(3);
    expect(panels(container)).toHaveLength(3);
  });

  it('wires aria-controls / aria-labelledby between each tab and its panel', () => {
    const { container } = render({ items: sampleItems });
    for (const tab of tabs(container)) {
      const panelId = tab.getAttribute('aria-controls')!;
      const panel = container.querySelector(`#${panelId}`)!;
      expect(panel.getAttribute('role')).toBe('tabpanel');
      expect(panel.getAttribute('aria-labelledby')).toBe(tab.id);
    }
  });

  it('generates collision-free ids across multiple instances', () => {
    const a = render({ items: sampleItems });
    const b = render({ items: sampleItems });
    const idsA = tabs(a.container).map(t => t.id);
    const idsB = tabs(b.container).map(t => t.id);
    expect(idsA.some(id => idsB.includes(id))).toBe(false);
  });

  it('selects the first tab by default and hides the rest', () => {
    const { container } = render({ items: sampleItems });
    expect(selectedTab(container)?.dataset.tabId).toBe('one');
    const visible = panels(container).filter(p => !p.hasAttribute('hidden'));
    expect(visible).toHaveLength(1);
    // the one visible panel is the one the selected tab controls
    expect(visible[0].id).toBe(
      selectedTab(container)?.getAttribute('aria-controls')
    );
  });

  it('honours defaultTab', () => {
    const { container } = render({ items: sampleItems, defaultTab: 'two' });
    expect(selectedTab(container)?.dataset.tabId).toBe('two');
  });

  it('active panel is focusable (tabindex=0)', () => {
    const { container } = render({ items: sampleItems });
    for (const p of panels(container)) {
      expect(p.getAttribute('tabindex')).toBe('0');
    }
  });

  it('drops the panel tabindex when a focusable arrives AFTER mount', async () => {
    // The show-time re-evaluation never runs for the panel selected first, so
    // an async focusable — a highlighter swapping in its own
    // `<pre tabindex="0">` is the real case — used to leave the region with
    // two tab stops, the APG anti-pattern this is here to prevent.
    const { container } = render({ items: sampleItems });
    const panel = panels(container)[0]!;
    expect(panel.getAttribute('tabindex'), 'empty panel is the tab stop').toBe(
      '0'
    );

    const pre = document.createElement('pre');
    pre.setAttribute('tabindex', '0');
    panel.appendChild(pre);
    await new Promise(resolve => setTimeout(resolve, 0));

    expect(
      panel.getAttribute('tabindex'),
      'the panel kept its tabindex beside a focusable child'
    ).toBeNull();
  });

  it('restores the panel tabindex when the focusable goes away', async () => {
    const { container } = render({ items: sampleItems });
    const panel = panels(container)[0]!;
    const pre = document.createElement('pre');
    pre.setAttribute('tabindex', '0');
    panel.appendChild(pre);
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(panel.getAttribute('tabindex')).toBeNull();

    pre.remove();
    await new Promise(resolve => setTimeout(resolve, 0));

    expect(
      panel.getAttribute('tabindex'),
      'an emptied panel is unreachable by keyboard'
    ).toBe('0');
  });

  it('roving tabindex: only the selected tab is in the tab sequence', () => {
    const { container } = render({ items: sampleItems, defaultTab: 'two' });
    const seq = tabs(container).map(t => t.getAttribute('tabindex'));
    // exactly one '0', on the selected tab
    expect(seq.filter(v => v === '0')).toHaveLength(1);
    expect(selectedTab(container)?.getAttribute('tabindex')).toBe('0');
  });
});

describe('<Tabs> — selection', () => {
  it('selects a tab on click', () => {
    const { container } = render({ items: sampleItems });
    tabs(container)[2].click();
    expect(selectedTab(container)?.dataset.tabId).toBe('three');
    const visible = panels(container).filter(p => !p.hasAttribute('hidden'));
    expect(visible[0].id).toBe(
      selectedTab(container)?.getAttribute('aria-controls')
    );
  });

  it('fires onChange with id and index (not on initial render)', () => {
    const calls: Array<[string, number]> = [];
    const { container } = render({
      items: sampleItems,
      onChange: (id, i) => calls.push([id, i]),
    });
    expect(calls).toHaveLength(0);
    tabs(container)[1].click();
    expect(calls).toEqual([['two', 1]]);
  });

  it('re-selecting the active tab is a no-op', () => {
    const calls: string[] = [];
    const { container } = render({
      items: sampleItems,
      onChange: id => calls.push(id),
    });
    tabs(container)[0].click(); // already selected
    expect(calls).toHaveLength(0);
  });
});

describe('<Tabs> — keyboard model', () => {
  it('automatic: ArrowRight moves focus and selects', () => {
    const { container } = render({ items: sampleItems });
    const first = tabs(container)[0];
    first.focus();
    key(first, 'ArrowRight');
    expect(document.activeElement).toBe(tabs(container)[1]);
    expect(selectedTab(container)?.dataset.tabId).toBe('two');
  });

  it('automatic: ArrowLeft wraps from first to last', () => {
    const { container } = render({ items: sampleItems });
    const first = tabs(container)[0];
    first.focus();
    key(first, 'ArrowLeft');
    expect(document.activeElement).toBe(tabs(container)[2]);
    expect(selectedTab(container)?.dataset.tabId).toBe('three');
  });

  it('Home/End jump to first/last', () => {
    const { container } = render({ items: sampleItems, defaultTab: 'two' });
    const mid = tabs(container)[1];
    mid.focus();
    key(mid, 'End');
    expect(document.activeElement).toBe(tabs(container)[2]);
    key(tabs(container)[2], 'Home');
    expect(document.activeElement).toBe(tabs(container)[0]);
  });

  it('manual: ArrowRight moves focus WITHOUT selecting; Enter selects', () => {
    const { container } = render({
      items: sampleItems,
      activation: 'manual',
    });
    const first = tabs(container)[0];
    first.focus();
    key(first, 'ArrowRight');
    expect(document.activeElement).toBe(tabs(container)[1]);
    // focus moved, selection unchanged
    expect(selectedTab(container)?.dataset.tabId).toBe('one');
    key(tabs(container)[1], 'Enter');
    expect(selectedTab(container)?.dataset.tabId).toBe('two');
  });

  it('manual: Space also selects the focused tab', () => {
    const { container } = render({ items: sampleItems, activation: 'manual' });
    const first = tabs(container)[0];
    first.focus();
    key(first, 'ArrowRight'); // focus 'two', selection still 'one'
    expect(selectedTab(container)?.dataset.tabId).toBe('one');
    key(tabs(container)[1], ' '); // Space activates
    expect(selectedTab(container)?.dataset.tabId).toBe('two');
  });

  it('vertical: sets aria-orientation and uses Down/Up', () => {
    const { container } = render({
      items: sampleItems,
      orientation: 'vertical',
    });
    expect(
      container
        .querySelector('[role="tablist"]')
        ?.getAttribute('aria-orientation')
    ).toBe('vertical');
    expect(
      container.querySelector('.ui-tabs')?.getAttribute('data-orientation')
    ).toBe('vertical');
    const first = tabs(container)[0];
    first.focus();
    key(first, 'ArrowDown');
    expect(document.activeElement).toBe(tabs(container)[1]);
  });
});

describe('<Tabs> — disabled tabs', () => {
  const withDisabled: TabItem[] = [
    { id: 'a', label: 'A', content: 'a' },
    { id: 'b', label: 'B', content: 'b', disabled: true },
    { id: 'c', label: 'C', content: 'c' },
  ];

  it('marks disabled tabs aria-disabled and out of the tab sequence', () => {
    const { container } = render({ items: withDisabled });
    const b = tabs(container).find(t => t.dataset.tabId === 'b')!;
    expect(b.getAttribute('aria-disabled')).toBe('true');
    expect(b.getAttribute('tabindex')).toBe('-1');
  });

  it('click on a disabled tab does not select it', () => {
    const { container } = render({ items: withDisabled });
    tabs(container)
      .find(t => t.dataset.tabId === 'b')!
      .click();
    expect(selectedTab(container)?.dataset.tabId).toBe('a');
  });

  it('does not let a disabled tab take focus on pointer/mouse down', () => {
    const { container } = render({ items: withDisabled });
    const b = tabs(container).find(t => t.dataset.tabId === 'b')!;
    // preventDefault stops the browser from focusing the disabled tab, across
    // mouse, touch, and pen (pointerdown) with mousedown as a fallback.
    for (const type of ['pointerdown', 'mousedown']) {
      const ev = new Event(type, { bubbles: true, cancelable: true });
      b.dispatchEvent(ev);
      expect(ev.defaultPrevented, `${type} should be prevented`).toBe(true);
    }
  });

  it('arrow nav skips the disabled tab', () => {
    const { container } = render({ items: withDisabled });
    const a = tabs(container).find(t => t.dataset.tabId === 'a')!;
    a.focus();
    key(a, 'ArrowRight');
    // skips 'b', lands on 'c'
    expect((document.activeElement as HTMLElement).dataset.tabId).toBe('c');
    expect(selectedTab(container)?.dataset.tabId).toBe('c');
  });

  it('defaultTab pointing at a disabled tab falls back to first enabled', () => {
    const { container } = render({ items: withDisabled, defaultTab: 'b' });
    expect(selectedTab(container)?.dataset.tabId).toBe('a');
  });
});

describe('<Tabs> — content mounting & cleanup', () => {
  it('mounts a { el, destroy } component and calls destroy on teardown', () => {
    let destroyed = false;
    const panelEl = document.createElement('p');
    panelEl.textContent = 'component panel';
    const items: TabItem[] = [
      {
        id: 'x',
        label: 'X',
        content: { el: panelEl, destroy: () => (destroyed = true) },
      },
    ];
    const { el, destroy } = Tabs({ items });
    document.body.appendChild(el);
    expect(el.querySelector('p')?.textContent).toBe('component panel');
    destroy();
    expect(destroyed).toBe(true);
  });

  it('string content is inserted as text, not HTML', () => {
    const items: TabItem[] = [
      { id: 'x', label: 'X', content: '<b>not bold</b>' },
    ];
    const { container } = render({ items });
    const panel = panels(container)[0];
    expect(panel.querySelector('b')).toBeNull();
    expect(panel.textContent).toBe('<b>not bold</b>');
  });

  it('destroy() empties the DOM and stops listeners', () => {
    const { el, destroy, container } = render({ items: sampleItems });
    destroy();
    expect(el.childNodes.length).toBe(0);
    // clicking a now-detached tab reference does nothing
    expect(selectedTab(container)).toBeNull();
  });

  it('destroy() is idempotent — content destroyers run at most once', () => {
    let destroyCount = 0;
    const panelEl = document.createElement('p');
    const { el, destroy } = Tabs({
      items: [
        {
          id: 'x',
          label: 'X',
          content: { el: panelEl, destroy: () => (destroyCount += 1) },
        },
      ],
    });
    document.body.appendChild(el);
    destroy();
    destroy(); // second call must be a no-op
    expect(destroyCount).toBe(1);
  });

  it('destroy() still runs later disposers when one throws', () => {
    let laterRan = false;
    const bad = document.createElement('p');
    const good = document.createElement('p');
    const { el, destroy } = Tabs({
      items: [
        {
          id: 'bad',
          label: 'Bad',
          content: {
            el: bad,
            destroy: () => {
              throw new Error('boom');
            },
          },
        },
        {
          id: 'good',
          label: 'Good',
          content: { el: good, destroy: () => (laterRan = true) },
        },
      ],
    });
    document.body.appendChild(el);
    expect(() => destroy()).not.toThrow();
    // the disposer after the throwing one still ran
    expect(laterRan).toBe(true);
    expect(el.childNodes.length).toBe(0);
  });
});

describe('<Tabs> — panel focusability (APG)', () => {
  it('a panel with no focusable child is focusable (tabindex=0)', () => {
    const { container } = render({ items: sampleItems });
    for (const p of panels(container)) {
      expect(p.getAttribute('tabindex')).toBe('0');
    }
  });

  it('a panel that already contains a focusable control is NOT a tab stop', () => {
    const withButton = document.createElement('div');
    withButton.appendChild(document.createElement('button'));
    const { container } = render({
      items: [
        { id: 'x', label: 'X', content: withButton },
        { id: 'y', label: 'Y', content: 'plain text' },
      ],
    });
    const [px, py] = panels(container);
    expect(px.hasAttribute('tabindex')).toBe(false); // has a <button> child
    expect(py.getAttribute('tabindex')).toBe('0'); // plain text
  });

  it('re-evaluates focusability when a panel is shown (async content)', () => {
    const asyncPanel = document.createElement('div'); // empty at mount
    const { container } = render({
      items: [
        { id: 'a', label: 'A', content: 'a' },
        { id: 'b', label: 'B', content: { el: asyncPanel } },
      ],
    });
    const bPanel = panels(container)[1];
    // Empty at mount → treated as a tab stop.
    expect(bPanel.getAttribute('tabindex')).toBe('0');
    // A focusable control mounts after the initial check.
    asyncPanel.appendChild(document.createElement('button'));
    // Showing the panel re-checks → no longer a redundant tab stop.
    tabs(container)[1].click();
    expect(bPanel.hasAttribute('tabindex')).toBe(false);
  });
});

describe('<Tabs> — id robustness', () => {
  it('wires tab↔panel correctly even when item.id has spaces / special chars', () => {
    const items: TabItem[] = [
      { id: 'a b', label: 'A', content: 'a' },
      { id: 'c.d:e', label: 'C', content: 'c' },
    ];
    const { container } = render({ items });
    for (const tab of tabs(container)) {
      const panelId = tab.getAttribute('aria-controls')!;
      // index-based id — a single valid IDREF, resolvable
      expect(panelId).not.toMatch(/[ .:]/);
      const panel = document.getElementById(panelId);
      expect(panel?.getAttribute('aria-labelledby')).toBe(tab.id);
    }
    // selection still keys off the original id
    tabs(container)[1].click();
    expect(selectedTab(container)?.dataset.tabId).toBe('c.d:e');
  });
});

describe('<Tabs> — indicator & fitted', () => {
  it('renders one decorative indicator inside the tablist', () => {
    const { container } = render({ items: sampleItems });
    const list = container.querySelector('[role="tablist"]')!;
    const indicators = list.querySelectorAll('.ui-tabs-indicator');
    expect(indicators).toHaveLength(1);
    expect(indicators[0].getAttribute('aria-hidden')).toBe('true');
    // not a tab / not focusable
    expect(indicators[0].getAttribute('role')).toBeNull();
  });

  it('fitted sets data-fitted on horizontal tabs', () => {
    const { container } = render({ items: sampleItems, fitted: true });
    expect(
      container.querySelector('.ui-tabs')?.getAttribute('data-fitted')
    ).toBe('true');
  });

  it('fitted is ignored for vertical orientation', () => {
    const { container } = render({
      items: sampleItems,
      fitted: true,
      orientation: 'vertical',
    });
    expect(
      container.querySelector('.ui-tabs')?.hasAttribute('data-fitted')
    ).toBe(false);
  });
});

describe('<Tabs> — degenerate input', () => {
  it('renders without throwing when every tab is disabled', () => {
    expect(() =>
      render({
        items: [
          { id: 'a', label: 'A', content: 'a', disabled: true },
          { id: 'b', label: 'B', content: 'b', disabled: true },
        ],
      })
    ).not.toThrow();
  });

  it('renders an empty tablist for empty items', () => {
    const { container } = render({ items: [] });
    expect(container.querySelector('[role="tablist"]')).toBeTruthy();
    expect(tabs(container)).toHaveLength(0);
  });
});

describe('<Tabs> — duplicate ids', () => {
  it('drops later items with a duplicate id (keeps the first)', () => {
    const { container } = render({
      items: [
        { id: 'x', label: 'First', content: 'first' },
        { id: 'x', label: 'Second', content: 'second' },
        { id: 'y', label: 'Y', content: 'y' },
      ],
    });
    // one tab + panel per unique id — the duplicate is dropped, not rendered
    expect(tabs(container).map(t => t.textContent?.trim())).toEqual([
      'First',
      'Y',
    ]);
    expect(panels(container)).toHaveLength(2);
    // no stale second panel, exactly one selected tab
    expect(
      panels(container).filter(p => !p.hasAttribute('hidden'))
    ).toHaveLength(1);
    expect(container.querySelectorAll('[aria-selected="true"]')).toHaveLength(
      1
    );
  });
});

describe('<Tabs> — DEV warnings', () => {
  it('warns when fitted is combined with vertical orientation', () => {
    const spy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    render({
      items: sampleItems,
      ariaLabel: 'x',
      fitted: true,
      orientation: 'vertical',
    });
    expect(spy.mock.calls.some(c => String(c[0]).includes('fitted'))).toBe(
      true
    );
    spy.mockRestore();
  });

  it('warns when ariaLabel is omitted', () => {
    const spy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    render({ items: sampleItems });
    expect(spy.mock.calls.some(c => String(c[0]).includes('ariaLabel'))).toBe(
      true
    );
    spy.mockRestore();
  });
});

describe('<Tabs> — a11y (axe)', () => {
  it('has no violations (horizontal, automatic)', async () => {
    const { container } = render({ items: sampleItems, ariaLabel: 'A11y' });
    expect(await axe(container)).toHaveNoViolations();
  });

  it('has no violations with a disabled tab', async () => {
    const { container } = render({
      ariaLabel: 'A11y disabled',
      items: [
        { id: 'a', label: 'A', content: 'a' },
        { id: 'b', label: 'B', content: 'b', disabled: true },
      ],
    });
    expect(await axe(container)).toHaveNoViolations();
  });
});
