// @vitest-environment jsdom
import { describe, it, expect, afterEach, vi } from 'vitest';

const stat = vi.hoisted(() => ({ throwOnDestroy: false }));
vi.mock('../src/atoms/content/stat/Stat', async importOriginal => {
  const mod =
    await importOriginal<typeof import('../src/atoms/content/stat/Stat')>();
  return {
    ...mod,
    Stat: (props: Parameters<typeof mod.Stat>[0]) => {
      const real = mod.Stat(props);
      return {
        el: real.el,
        destroy: () => {
          real.destroy();
          if (stat.throwOnDestroy) throw new Error('stat teardown');
        },
      };
    },
  };
});
import { axe } from 'vitest-axe';
import { signal } from '@pithyjs/signals';
import {
  StatTile,
  DELTA_TONES,
  type StatTileDelta,
  type StatTileProps,
} from '../src/atoms/data/stat-tile/StatTile';
import { expectNoA11yViolations } from './helpers/a11y';

const destroyers: Array<() => void> = [];

// Mounted inside <main> so axe's region rule is satisfied.
function mount(props: StatTileProps) {
  const main = document.createElement('main');
  const result = StatTile(props);
  main.appendChild(result.el);
  document.body.appendChild(main);
  destroyers.push(result.destroy, () => main.remove());
  return { ...result, main };
}

afterEach(() => {
  while (destroyers.length) destroyers.pop()!();
  document.body.innerHTML = '';
  vi.restoreAllMocks();
});

const q = (el: HTMLElement, sel: string) => el.querySelector<HTMLElement>(sel);
const delta = (el: HTMLElement) => q(el, '.ui-stat-tile-delta');
const value = (el: HTMLElement) => q(el, '.ui-stat-value')!;

const NOW = new Date(2026, 10, 19, 12, 0);
const now = () => NOW;

describe('<StatTile> structure', () => {
  // @codex:example pithy.ui-kit.stat-tile
  it('renders the value and label inside a metric frame', () => {
    const { el } = mount({
      label: 'Completion',
      value: '38%',
      sampleSize: '12 of 41 sessions',
      asOf: new Date(2026, 10, 19, 8, 12),
      now,
    });
    expect(el.classList.contains('ui-metric-frame')).toBe(true);
    expect(el.classList.contains('ui-stat-tile-frame')).toBe(true);
    expect(value(el).textContent).toBe('38%');
    expect(q(el, '.ui-stat-label')!.textContent).toBe('Completion');
    expect(q(el, '.ui-metric-frame-sample')!.textContent).toBe(
      '12 of 41 sessions'
    );
    expect(delta(el)).toBeNull();
  });

  it('marks the frame title for hiding but keeps it as the section name', () => {
    const { el } = mount({ label: 'Completion', value: '38%' });
    const heading = q(el, 'h3')!;
    expect(heading.textContent).toBe('Completion');
    expect(heading.classList.contains('ui-metric-frame-title-hidden')).toBe(
      true
    );
    expect(el.getAttribute('aria-labelledby')).toBe(heading.id);
  });

  it('renders the description', () => {
    const { el } = mount({
      label: 'Median',
      value: '14 min',
      description: 'vs last week',
    });
    expect(q(el, '.ui-stat-description')!.textContent).toBe('vs last week');
  });

  it('passes color to the stat', () => {
    const { el } = mount({ label: 'A', value: '1', color: 'success' });
    expect(q(el, '.ui-stat')!.getAttribute('data-color')).toBe('success');
  });

  it('passes id and level to the frame', () => {
    const { el } = mount({ label: 'A', value: '1', id: 'tile', level: 4 });
    expect(el.id).toBe('tile');
    expect(q(el, 'h4')).not.toBeNull();
  });

  it('marks emphasis on the frame', () => {
    const { el } = mount({ label: 'A', value: '1', emphasis: true });
    expect(el.dataset.emphasis).toBe('true');
  });

  it('exports the tone list', () => {
    expect(DELTA_TONES).toEqual(['good', 'bad', 'neutral']);
  });
});

describe('<StatTile> delta', () => {
  it.each([
    ['good', 'success', 'subtle'],
    ['bad', 'danger', 'subtle'],
    ['neutral', 'info', 'outline'],
  ] as const)('maps tone %s to %s / %s', (tone, color, variant) => {
    const { el } = mount({
      label: 'A',
      value: '1',
      delta: { text: '+4 pts', tone },
    });
    const badge = delta(el)!;
    expect(badge.textContent).toBe('+4 pts');
    expect(badge.getAttribute('data-color')).toBe(color);
    expect(badge.getAttribute('data-variant')).toBe(variant);
    expect(badge.getAttribute('data-size')).toBe('sm');
  });

  it('exposes delta.label as hidden text in place of the badge text', () => {
    const { el } = mount({
      label: 'A',
      value: '1',
      delta: { text: '+4', tone: 'good', label: 'Up 4 points, improving' },
    });
    const badge = delta(el)!;
    expect(badge.getAttribute('aria-hidden')).toBe('true');
    expect(badge.hasAttribute('aria-label')).toBe(false);
    const hidden = q(el, '.ui-stat-tile-delta-label')!;
    expect(hidden.textContent).toBe('Up 4 points, improving');
    expect(hidden.classList.contains('u-sr-only')).toBe(true);
    expect(hidden.parentElement).toBe(badge.parentElement);
    expect(hidden.previousElementSibling).toBe(badge);
  });

  it('keeps the badge exposed without delta.label', () => {
    const { el } = mount({
      label: 'A',
      value: '1',
      delta: { text: '+4', tone: 'good' },
    });
    expect(delta(el)!.hasAttribute('aria-hidden')).toBe(false);
    expect(delta(el)!.hasAttribute('aria-label')).toBe(false);
    expect(q(el, '.ui-stat-tile-delta-label')).toBeNull();
  });

  it('treats an unknown tone as neutral and warns once', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const d = signal<StatTileDelta | undefined>({
      text: '?',
      tone: 'great' as never,
    });
    const { el } = mount({ label: 'A', value: '1', delta: d });
    expect(delta(el)!.getAttribute('data-color')).toBe('info');
    expect(delta(el)!.getAttribute('data-variant')).toBe('outline');
    d.set({ text: '??', tone: 'great' as never });
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0]![0]).toContain('[<StatTile>] Invalid tone');
  });
});

describe('<StatTile> reactivity', () => {
  it('updates the value and description in place', () => {
    const v = signal('38%');
    const desc = signal('this week');
    const { el } = mount({
      label: 'A',
      value: v,
      description: desc,
    });
    expect(value(el).textContent).toBe('38%');
    v.set('41%');
    desc.set('last week');
    expect(value(el).textContent).toBe('41%');
    expect(q(el, '.ui-stat-description')!.textContent).toBe('last week');
  });

  it('adds, updates, re-tones and removes the delta badge', () => {
    const d = signal<StatTileDelta | undefined>(undefined);
    const { el } = mount({ label: 'A', value: '1', delta: d });
    const tile = q(el, '.ui-stat-tile')!;
    expect(delta(el)).toBeNull();

    d.set({ text: '+4 pts', tone: 'good' });
    const first = delta(el)!;
    expect(first.textContent).toBe('+4 pts');
    expect(first.getAttribute('data-color')).toBe('success');
    expect(first.previousElementSibling).toBe(q(el, '.ui-stat'));

    d.set({ text: '+6 pts', tone: 'good' });
    expect(delta(el)!.textContent).toBe('+6 pts');

    d.set({ text: '−2 pts', tone: 'bad' });
    const second = delta(el)!;
    expect(second.getAttribute('data-color')).toBe('danger');
    expect(second.textContent).toBe('−2 pts');
    expect(el.querySelectorAll('.ui-stat-tile-delta')).toHaveLength(1);
    expect(second.parentElement).toBe(tile);
    expect(second.previousElementSibling).toBe(q(el, '.ui-stat'));

    d.set(undefined);
    expect(delta(el)).toBeNull();
    d.set({ text: '0', tone: 'neutral' });
    expect(delta(el)!.getAttribute('data-variant')).toBe('outline');
  });

  it('adds, changes and removes the hidden label', () => {
    const d = signal<StatTileDelta | undefined>({
      text: '+4',
      tone: 'good',
      label: 'Up 4',
    });
    const { el } = mount({ label: 'A', value: '1', delta: d });
    const hidden = () => el.querySelectorAll('.ui-stat-tile-delta-label');

    d.set({ text: '+4', tone: 'good', label: 'Up 4 points' });
    expect(hidden()).toHaveLength(1);
    expect(hidden()[0]!.textContent).toBe('Up 4 points');
    expect(delta(el)!.getAttribute('aria-hidden')).toBe('true');

    d.set({ text: '+4', tone: 'good' });
    expect(hidden()).toHaveLength(0);
    expect(delta(el)!.hasAttribute('aria-hidden')).toBe(false);

    d.set({ text: '+4', tone: 'good', label: 'Up' });
    expect(hidden()).toHaveLength(1);
    d.set(undefined);
    expect(hidden()).toHaveLength(0);
    expect(delta(el)).toBeNull();
  });

  it('rebuilds the badge on a label-only change', () => {
    const d = signal<StatTileDelta | undefined>({ text: '+4', tone: 'good' });
    const { el } = mount({ label: 'A', value: '1', delta: d });
    const first = delta(el)!;
    d.set({ text: '+4', tone: 'good', label: 'Up 4' });
    expect(delta(el)).not.toBe(first);
    expect(first.isConnected).toBe(false);
  });

  it('renders a non-string delta text as text', () => {
    const { el } = mount({
      label: 'A',
      value: '1',
      delta: { text: 4 as never, tone: 'good' },
    });
    expect(delta(el)!.textContent).toBe('4');
  });
});

describe('<StatTile> messages', () => {
  it('passes a message per state to its frame', () => {
    const { el } = mount({
      label: 'Studio export completion',
      value: '—',
      state: 'empty',
      messages: {
        error: "Couldn't load this metric.",
        empty: 'No Studio exports started yet.',
      },
    });
    expect(q(el, '.ui-metric-frame-notice')!.textContent).toBe(
      'No Studio exports started yet.'
    );
  });
});

describe('<StatTile> frame states', () => {
  it('hides the body while loading', () => {
    const state = signal<'ready' | 'loading'>('loading');
    const { el } = mount({ label: 'A', value: '1', state });
    expect(el.dataset.state).toBe('loading');
    expect(q(el, '.ui-metric-frame-body')!.getAttribute('aria-busy')).toBe(
      'true'
    );
    state.set('ready');
    expect(el.dataset.state).toBe('ready');
  });

  it('shows the stale notice and age', () => {
    const { el } = mount({
      label: 'A',
      value: '1',
      state: 'stale',
      asOf: new Date(2026, 10, 18, 5, 0),
      message: 'Source is behind',
      now,
    });
    expect(el.dataset.state).toBe('stale');
    expect(q(el, '.ui-metric-frame-state')!.textContent).toBe('Stale');
    expect(q(el, '.ui-metric-frame-notice')!.textContent).toBe(
      'Source is behind'
    );
    expect(q(el, '.ui-metric-frame-asof')!.textContent).toContain('ago');
  });

  it('accepts an ISO string for asOf and a reactive sample size', () => {
    const n = signal<string | undefined>('9 of 10');
    const { el } = mount({
      label: 'A',
      value: '1',
      asOf: '2026-11-19T08:12:00Z',
      sampleSize: n,
      now,
    });
    expect(q(el, '.ui-metric-frame-asof')!.getAttribute('datetime')).toBe(
      '2026-11-19T08:12:00.000Z'
    );
    n.set('10 of 10');
    expect(q(el, '.ui-metric-frame-sample')!.textContent).toBe('10 of 10');
  });
});

describe('<StatTile> destroy', () => {
  it('is idempotent and stops every effect', () => {
    const v = signal('1');
    const d = signal<StatTileDelta | undefined>({ text: '+1', tone: 'good' });
    const readValue = vi.fn(() => v());
    const readDelta = vi.fn(() => d());
    const { el, destroy } = mount({
      label: 'A',
      value: readValue,
      delta: readDelta,
    });
    destroy();
    expect(() => destroy()).not.toThrow();
    readValue.mockClear();
    readDelta.mockClear();
    v.set('2');
    d.set({ text: '+2', tone: 'bad' });
    expect(readValue).not.toHaveBeenCalled();
    expect(readDelta).not.toHaveBeenCalled();
    expect(el.children).toHaveLength(0);
  });

  it('still tears down the badge and frame when a disposer throws', () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const d = signal<StatTileDelta | undefined>({
      text: '+1',
      tone: 'good',
      label: 'Up 1',
    });
    const { el, destroy } = mount({ label: 'A', value: '1', delta: d });
    // The tile's own wrapper: the frame's teardown detaches it but leaves its
    // children, so only StatTile's later disposers can empty it.
    const wrap = q(el, '.ui-stat-tile')!;
    const badge = delta(el)!;
    stat.throwOnDestroy = true;
    try {
      expect(() => destroy()).not.toThrow();
    } finally {
      stat.throwOnDestroy = false;
    }
    expect(error).toHaveBeenCalled();
    expect(badge.parentNode).toBeNull();
    expect(wrap.querySelector('.ui-stat-tile-delta-label')).toBeNull();
    expect(el.children).toHaveLength(0);
    d.set({ text: '+2', tone: 'bad' });
    expect(wrap.querySelector('.ui-stat-tile-delta')).toBeNull();
  });
});

describe('<StatTile> values from a data binding', () => {
  it('renders a numeric value from an accessor', () => {
    const { el } = mount({ label: 'A', value: () => 38 as unknown as string });
    expect(value(el).textContent).toBe('38');
  });

  it('coerces a non-string delta label instead of throwing', () => {
    const { el } = mount({
      label: 'A',
      value: '1',
      delta: { text: '+1', tone: 'good', label: 4 as unknown as string },
    });
    expect(q(el, '.ui-stat-tile-delta-label')!.textContent).toBe('4');
  });

  it.each([
    ['NaN', NaN],
    ['an object', {}],
    ['false', false],
  ])('ignores %s as a delta label', (_name, label) => {
    const { el } = mount({
      label: 'A',
      value: '1',
      delta: { text: '+1', tone: 'good', label: label as unknown as string },
    });
    expect(delta(el)!.textContent).toBe('+1');
    expect(q(el, '.ui-stat-tile-delta-label')).toBeNull();
  });

  it('renders nothing for a value accessor that returns NaN or an object', () => {
    const v = signal<unknown>(NaN);
    const { el } = mount({ label: 'A', value: () => v() as string });
    expect(value(el).textContent).toBe('');
    v.set({});
    expect(value(el).textContent).toBe('');
    v.set(0);
    expect(value(el).textContent).toBe('0');
  });

  it('keeps the badge when a reactive delta gets a numeric label', () => {
    const d = signal<StatTileDelta | undefined>({ text: '+1', tone: 'good' });
    const { el } = mount({ label: 'A', value: '1', delta: d });
    d.set({ text: '+2', tone: 'bad', label: 7 as unknown as string });
    expect(delta(el)!.textContent).toBe('+2');
    expect(q(el, '.ui-stat-tile-delta-label')!.textContent).toBe('7');
  });
});

describe('<StatTile> a11y', () => {
  it('names the tile in the heading when a JS caller passes a number', () => {
    const { el } = mount({ label: 2026 as unknown as string, value: '1' });
    expect(q(el, 'h3')!.textContent).toBe('2026');
    expect(q(el, '.ui-stat-label')!.textContent).toBe('2026');
  });

  it('names the tile once: the visible label is hidden from assistive tech', () => {
    const { el } = mount({ label: 'Completion', value: '38%' });
    expect(q(el, 'h3')!.textContent).toBe('Completion');
    expect(q(el, '.ui-stat-label')!.getAttribute('aria-hidden')).toBe('true');
  });

  it('has no axe violations with a labelled delta', async () => {
    const { main } = mount({
      label: 'Completion',
      value: '38%',
      description: 'vs last week',
      delta: { text: '+4 pts', tone: 'good', label: 'Up 4 points' },
      sampleSize: '12 of 41 sessions',
      asOf: '2026-11-19T08:12:00Z',
      now,
    });
    await expectNoA11yViolations(main);
    const results = await axe(main);
    expect(
      results.incomplete.filter(r => r.id === 'aria-prohibited-attr')
    ).toEqual([]);
  });

  it.each(DELTA_TONES)('has no axe violations for tone %s', async tone => {
    const { main } = mount({
      label: `Tile ${tone}`,
      value: '1',
      delta: { text: '+1', tone },
    });
    await expectNoA11yViolations(main);
  });

  it('has no axe violations while loading', async () => {
    const { main } = mount({ label: 'Loading', value: '1', state: 'loading' });
    await expectNoA11yViolations(main);
  });
});
