// @vitest-environment jsdom
import { describe, it, expect, afterEach, vi } from 'vitest';

const projections = vi.hoisted(() => [] as Array<ReturnType<typeof vi.fn>>);
vi.mock('@pithyjs/core', async importOriginal => {
  const mod = await importOriginal<typeof import('@pithyjs/core')>();
  return {
    ...mod,
    captureChildren: () => {
      const real = mod.captureChildren();
      const destroy = vi.fn(real.destroy);
      projections.push(destroy);
      return { el: real.el, destroy };
    },
  };
});
import { batch, signal } from '@pithyjs/signals';
import type { PithyNode } from '@pithyjs/compiler';
import {
  MetricFrame,
  METRIC_STATES,
  type MetricState,
  type MetricFrameProps,
} from '../src/atoms/data/metric-frame/MetricFrame';
import { expectNoA11yViolations } from './helpers/a11y';

const destroyers: Array<() => void> = [];

// Mounted inside <main> so axe's region rule is satisfied.
function mount(props: MetricFrameProps) {
  const main = document.createElement('main');
  const result = MetricFrame(props);
  main.appendChild(result.el);
  document.body.appendChild(main);
  destroyers.push(result.destroy, () => main.remove());
  return { ...result, main };
}

afterEach(() => {
  while (destroyers.length) destroyers.pop()!();
  document.body.innerHTML = '';
});

const q = (el: HTMLElement, sel: string) => el.querySelector<HTMLElement>(sel)!;
const stamp = (el: HTMLElement) =>
  el.querySelector<HTMLTimeElement>('.ui-metric-frame-asof')!;
const live = (el: HTMLElement) => q(el, '[role="status"]');
const sample = (el: HTMLElement) => q(el, '.ui-metric-frame-sample');
const tag = (el: HTMLElement) => q(el, '.ui-metric-frame-state');
const notice = (el: HTMLElement) => q(el, '.ui-metric-frame-notice');
const footer = (el: HTMLElement) => q(el, '.ui-metric-frame-meta');
const body = (el: HTMLElement) => q(el, '.ui-metric-frame-body');

// Local-time constructors keep the suite timezone-independent.
const NOW = new Date(2026, 10, 19, 12, 0);
const now = () => NOW;
const pad2 = (n: number) => String(n).padStart(2, '0');
const clockOf = (d: Date) => `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;

describe('<MetricFrame> structure', () => {
  // @codex:example pithy.ui-kit.metric-frame
  it('renders a labelled section with heading, body and meta', () => {
    const { el } = mount({
      label: 'Median response',
      content: 'body',
      sampleSize: '12 of 41 sessions',
      asOf: new Date(2026, 10, 19, 8, 12),
      now,
    });
    expect(el.tagName).toBe('SECTION');
    expect(el.classList.contains('ui-metric-frame')).toBe(true);
    const heading = q(el, 'h3');
    expect(heading.textContent).toBe('Median response');
    expect(el.getAttribute('aria-labelledby')).toBe(heading.id);
    expect(heading.id).toMatch(/^ui-metric-frame-\d+$/);
    expect(body(el).textContent).toBe('body');
    expect(sample(el).textContent).toBe('12 of 41 sessions');
    expect(stamp(el).textContent).toBe('as of 08:12');
  });

  it('gives each frame a unique heading id', () => {
    const a = mount({ label: 'A', content: 'a' });
    const b = mount({ label: 'B', content: 'b' });
    expect(q(a.el, 'h3').id).not.toBe(q(b.el, 'h3').id);
  });

  it('marks the label for hiding when labelHidden', () => {
    const { el } = mount({ label: 'A', content: 'a', labelHidden: true });
    expect(q(el, 'h3').classList.contains('ui-metric-frame-title-hidden')).toBe(
      true
    );
    expect(el.getAttribute('aria-labelledby')).toBe(q(el, 'h3').id);
  });

  it('shows the label by default', () => {
    const { el } = mount({ label: 'A', content: 'a' });
    expect(q(el, 'h3').classList.contains('ui-metric-frame-title-hidden')).toBe(
      false
    );
  });

  it('uses the level prop for the heading tag', () => {
    const { el } = mount({ label: 'A', content: 'a', level: 4 });
    expect(el.querySelector('h4')).not.toBeNull();
    expect(el.querySelector('h3')).toBeNull();
  });

  it('applies id and emphasis', () => {
    const { el } = mount({
      label: 'A',
      content: 'a',
      id: 'mf',
      emphasis: true,
    });
    expect(el.id).toBe('mf');
    expect(el.dataset.emphasis).toBe('true');
  });

  it('has no emphasis attribute by default', () => {
    const { el } = mount({ label: 'A', content: 'a' });
    expect(el.hasAttribute('data-emphasis')).toBe(false);
  });

  it('exports the five states', () => {
    expect([...METRIC_STATES]).toEqual([
      'ready',
      'loading',
      'empty',
      'stale',
      'error',
    ]);
  });
});

describe('<MetricFrame> states', () => {
  it('ready: no tag, not busy, silent live region', () => {
    const { el } = mount({ label: 'A', content: 'a' });
    expect(el.dataset.state).toBe('ready');
    expect(tag(el).textContent).toBe('');
    expect(body(el).getAttribute('aria-busy')).toBe('false');
    expect(live(el).textContent).toBe('');
  });

  it('treats an empty sampleSize like unset: no placeholder, no meta line', () => {
    const { el } = mount({ label: 'A', content: 'a', sampleSize: '' });
    expect(sample(el).textContent).toBe('');
    expect(footer(el).hidden).toBe(true);
  });

  it('falls back to ready (with one warning) on an unknown state', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const bad = signal('bogus');
    const { el } = mount({
      label: 'A',
      content: 'a',
      state: (() => bad()) as () => 'ready',
    });
    expect(el.dataset.state).toBe('ready');
    bad.set('nope');
    expect(el.dataset.state).toBe('ready');
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0]![0]).toContain('Invalid state');
    warn.mockRestore();
  });

  it('keeps the visible notice out of the live region role', () => {
    const { el } = mount({ label: 'A', content: 'a', state: 'error' });
    expect(notice(el).hasAttribute('role')).toBe(false);
    expect(el.querySelectorAll('[role="status"]')).toHaveLength(1);
    expect(live(el).classList.contains('u-sr-only')).toBe(true);
  });

  it('announces each state, with the message when present', () => {
    const cases: Array<[MetricState, string | undefined, string]> = [
      ['ready', 'ignored', ''],
      ['loading', undefined, 'Loading'],
      ['empty', undefined, 'No data yet'],
      ['empty', 'No sessions', 'No data yet: No sessions'],
      ['stale', 'Behind', 'Stale: Behind'],
      ['error', undefined, 'Could not load'],
      ['error', 'Timed out', 'Could not load: Timed out'],
    ];
    for (const [state, message, text] of cases) {
      const { el } = mount({ label: 'A', content: 'a', state, message });
      expect(live(el).textContent).toBe(text);
    }
  });

  it('updates the live region when the state changes', () => {
    const state = signal<MetricState>('ready');
    const { el } = mount({ label: 'A', content: 'a', state: () => state() });
    expect(live(el).textContent).toBe('');
    state.set('error');
    expect(live(el).textContent).toBe('Could not load');
    state.set('loading');
    expect(live(el).textContent).toBe('Loading');
  });

  it('loading: busy, skeleton aria-hidden, no meta line', () => {
    const { el } = mount({
      label: 'A',
      content: 'a',
      state: 'loading',
      sampleSize: 'n = 9',
    });
    expect(el.dataset.state).toBe('loading');
    expect(tag(el).textContent).toBe('');
    expect(body(el).getAttribute('aria-busy')).toBe('true');
    expect(q(el, '.ui-metric-frame-skeleton').getAttribute('aria-hidden')).toBe(
      'true'
    );
    expect(sample(el).textContent).toBe('');
    expect(stamp(el).textContent).toBe('');
    expect(stamp(el).hasAttribute('datetime')).toBe(false);
    expect(footer(el).hidden).toBe(true);
  });

  it('empty: tag and notice message; no sample or stamp, even when given', () => {
    const { el } = mount({
      label: 'A',
      content: 'a',
      state: 'empty',
      sampleSize: '12 of 41',
      message: 'No sessions this week',
    });
    expect(el.dataset.state).toBe('empty');
    expect(tag(el).textContent).toBe('No data yet');
    expect(notice(el).textContent).toBe('No sessions this week');
    expect(live(el).textContent).toBe('No data yet: No sessions this week');
    expect(sample(el).textContent).toBe('');
    expect(stamp(el).textContent).toBe('');
    expect(footer(el).hidden).toBe(true);
  });

  it('error: tag and notice; no meta line, even with a sample and a time', () => {
    const { el } = mount({
      label: 'A',
      content: 'a',
      state: 'error',
      message: 'Timed out',
      sampleSize: '12 of 41',
      asOf: new Date(2026, 10, 19, 11, 0),
      now,
    });
    expect(tag(el).textContent).toBe('Could not load');
    expect(notice(el).textContent).toBe('Timed out');
    expect(footer(el).hidden).toBe(true);
    expect(footer(el).textContent).not.toMatch(/n = 0|no data|as of/);
  });

  it('stale: tag, note and ago in the stamp', () => {
    const { el } = mount({
      label: 'A',
      content: 'a',
      state: 'stale',
      message: 'Source is behind',
      sampleSize: 'n = 9',
      asOf: new Date(2026, 10, 19, 11, 48),
      now,
    });
    expect(tag(el).textContent).toBe('Stale');
    expect(notice(el).textContent).toBe('Source is behind');
    expect(sample(el).textContent).toBe('n = 9');
    expect(stamp(el).textContent).toBe('as of 11:48 · 12 min ago');
  });

  it('prints no placeholder when ready without sampleSize or asOf', () => {
    const { el } = mount({ label: 'A', content: 'a' });
    expect(sample(el).textContent).toBe('');
    expect(stamp(el).textContent).toBe('');
    expect(footer(el).hidden).toBe(true);
  });

  it('shows only the part that was given', () => {
    const at = new Date(2026, 10, 19, 11, 0);
    const timeOnly = mount({ label: 'A', content: 'a', asOf: at, now }).el;
    expect(footer(timeOnly).hidden).toBe(false);
    expect(sample(timeOnly).textContent).toBe('');
    expect(stamp(timeOnly).textContent).toBe('as of 11:00');
    const sampleOnly = mount({
      label: 'A',
      content: 'a',
      sampleSize: 'n = 3',
    }).el;
    expect(footer(sampleOnly).hidden).toBe(false);
    expect(sample(sampleOnly).textContent).toBe('n = 3');
    expect(stamp(sampleOnly).textContent).toBe('');
  });
});

describe('<MetricFrame> messages', () => {
  const MESSAGES = {
    error: "Couldn't load this metric.",
    empty: 'No exports started yet.',
  };

  it('shows the message for the current state, and follows the state', () => {
    const state = signal<MetricState>('error');
    const { el } = mount({
      label: 'A',
      content: 'a',
      state: () => state(),
      messages: MESSAGES,
    });
    expect(notice(el).textContent).toBe(MESSAGES.error);
    expect(live(el).textContent).toBe(`Could not load: ${MESSAGES.error}`);
    state.set('empty');
    expect(notice(el).textContent).toBe(MESSAGES.empty);
    expect(live(el).textContent).toBe(`No data yet: ${MESSAGES.empty}`);
    // A state it does not name falls back to `message`, here unset.
    state.set('stale');
    expect(notice(el).textContent).toBe('');
    expect(live(el).textContent).toBe('Stale');
  });

  it('falls back to message for a state it does not name', () => {
    const { el } = mount({
      label: 'A',
      content: 'a',
      state: 'stale',
      message: 'Behind',
      messages: { error: 'x' },
    });
    expect(notice(el).textContent).toBe('Behind');
  });

  it('ignores inherited and non-string entries', () => {
    const { el } = mount({
      label: 'A',
      content: 'a',
      state: 'error',
      message: 'fallback',
      messages: Object.assign(Object.create({ error: 'inherited' }), {
        empty: 7,
      }) as never,
    });
    expect(notice(el).textContent).toBe('fallback');
  });
});

describe('<MetricFrame> asOf', () => {
  it('accepts a Date and sets datetime', () => {
    const at = new Date(2026, 10, 19, 8, 5);
    const { el } = mount({ label: 'A', content: 'a', asOf: at, now });
    expect(stamp(el).dateTime).toBe(at.toISOString());
    expect(stamp(el).textContent).toBe('as of 08:05');
  });

  it('accepts an ISO string', () => {
    const at = new Date(2026, 10, 19, 9, 30);
    const { el } = mount({
      label: 'A',
      content: 'a',
      asOf: at.toISOString(),
      now,
    });
    expect(stamp(el).dateTime).toBe(at.toISOString());
    expect(stamp(el).textContent).toBe('as of 09:30');
  });

  it('accepts a Date created by another window', () => {
    const iframe = document.createElement('iframe');
    document.body.appendChild(iframe);
    const ForeignDate = (iframe.contentWindow as unknown as typeof globalThis)
      .Date;
    const at = new ForeignDate(new Date(2026, 10, 19, 7, 45).getTime());
    expect(at instanceof Date).toBe(false);
    const { el } = mount({ label: 'A', content: 'a', asOf: at, now });
    expect(stamp(el).dateTime).toBe(at.toISOString());
    expect(stamp(el).textContent).toBe('as of 07:45');
  });

  it('treats an unparsable string like no asOf', () => {
    const { el } = mount({ label: 'A', content: 'a', asOf: 'not a date', now });
    expect(stamp(el).textContent).toBe('');
    expect(footer(el).hidden).toBe(true);
    expect(stamp(el).hasAttribute('datetime')).toBe(false);
  });

  it('prefixes the weekday on another day', () => {
    // 2026-11-17 is a Tuesday
    const { el } = mount({
      label: 'A',
      content: 'a',
      asOf: new Date(2026, 10, 17, 1, 10),
      now,
    });
    expect(stamp(el).textContent).toBe('as of Tue 01:10');
  });

  const at = (asOf: Date | string) =>
    stamp(mount({ label: 'A', content: 'a', asOf, now }).el).textContent;

  it('prefixes the weekday up to five days back', () => {
    expect(at(new Date(2026, 10, 18, 9, 0))).toBe('as of Wed 09:00');
    expect(at(new Date(2026, 10, 14, 9, 0))).toBe('as of Sat 09:00');
  });

  it('shows the date from six days back, so a week-old stamp never reads as this week', () => {
    expect(at(new Date(2026, 10, 13, 9, 0))).toBe('as of 13 Nov 09:00');
    expect(at(new Date(2026, 10, 12, 9, 0))).toBe('as of 12 Nov 09:00');
    expect(at(new Date(2026, 10, 5, 9, 0))).toBe('as of 5 Nov 09:00');
  });

  it('adds the year when it differs from now', () => {
    expect(at(new Date(2025, 10, 20, 9, 0))).toBe('as of 20 Nov 2025 09:00');
  });

  it('shows the date for a later day', () => {
    expect(at(new Date(2026, 10, 20, 9, 0))).toBe('as of 20 Nov 09:00');
    expect(at(new Date(2026, 10, 26, 9, 0))).toBe('as of 26 Nov 09:00');
  });

  it.each([
    '5',
    'Nov 19',
    '2026-11-19',
    '2026-11-19T08:12',
    '  ',
    '2026-02-30T08:12:00Z',
    '2026-11-19T24:00:00Z',
    '2026-11-19T08:60:00Z',
    '2026-11-19t08:12:00z',
    '2026-11-19T08:12:00+0000',
    '2023-02-29T08:12:00Z',
    '1900-02-29T08:12:00Z',
    '2026-04-31T08:12:00Z',
    '2026-13-01T08:12:00Z',
    '2026-00-01T08:12:00Z',
  ])('treats the non-ISO string %j like no asOf', asOf => {
    expect(at(asOf)).toBe('');
  });

  it('accepts an ISO date-time with an offset', () => {
    // Built from a local time on NOW's day, so it is NOW's day in every time
    // zone: a fixed 08:12 UTC is the previous day in Anchorage and Honolulu.
    const local = new Date(2026, 10, 19, 8, 12);
    const iso = local.toISOString().replace('Z', '+00:00');
    expect(at(iso)).toBe(`as of ${clockOf(local)}`);
  });

  it('keeps the stamp text node when a tick leaves the text alone', () => {
    const tick = signal(NOW);
    const { el } = mount({
      label: 'A',
      content: 'a',
      asOf: new Date(2026, 10, 19, 9, 0),
      now: () => tick(),
    });
    const node = stamp(el).firstChild;
    tick.set(new Date(2026, 10, 19, 12, 1));
    expect(stamp(el).firstChild).toBe(node);
    expect(stamp(el).textContent).toBe('as of 09:00');
  });

  it('does not take year 99 for 1999', () => {
    const old = new Date(NOW);
    old.setFullYear(99);
    const now99 = new Date(NOW);
    now99.setFullYear(1999);
    const { el } = mount({
      label: 'A',
      content: 'a',
      asOf: old,
      now: () => now99,
    });
    expect(stamp(el).textContent).toBe(`as of 19 Nov 99 ${clockOf(old)}`);
  });

  it('accepts the six-digit year that toISOString writes past 9999', () => {
    const far = new Date(Date.UTC(2026, 10, 19, 12));
    far.setUTCFullYear(10000);
    const iso = far.toISOString();
    expect(iso.startsWith('+010000-')).toBe(true);
    const { el } = mount({ label: 'A', content: 'a', asOf: iso, now });
    expect(stamp(el).dateTime).toBe(iso);
  });

  it.each(['2024-02-29T08:12:00Z', '2000-02-29T08:12:00Z'])(
    'accepts the leap day %s',
    asOf => {
      expect(at(asOf)).not.toBe('');
    }
  );

  it('accepts an offset time at the earliest Date, past which its midnight lies', () => {
    const iso = '-271821-04-19T23:00:00.000-01:00';
    const { el } = mount({ label: 'A', content: 'a', asOf: iso, now });
    expect(stamp(el).dateTime).toBe('-271821-04-20T00:00:00.000Z');
  });

  it('reads two times on the local day of the earliest Date as the same day', () => {
    const edge = new Date(-8.64e15);
    const { el } = mount({
      label: 'A',
      content: 'a',
      asOf: edge,
      now: () => new Date(-8.64e15 + 60_000),
    });
    expect(stamp(el).textContent).toBe(`as of ${clockOf(edge)}`);
  });

  it('rejects the year -000000', () => {
    expect(at('-000000-01-01T00:00:00Z')).toBe('');
  });

  it('zero-pads hours and minutes', () => {
    const { el } = mount({
      label: 'A',
      content: 'a',
      asOf: new Date(2026, 10, 19, 0, 7),
      now,
    });
    expect(stamp(el).textContent).toBe('as of 00:07');
  });

  const stale = (asOf: Date) =>
    stamp(mount({ label: 'A', content: 'a', state: 'stale', asOf, now }).el)
      .textContent;

  it('stale ago: just now', () => {
    expect(stale(new Date(2026, 10, 19, 11, 59, 45))).toBe(
      'as of 11:59 · just now'
    );
  });

  it('stale ago: minutes', () => {
    expect(stale(new Date(2026, 10, 19, 11, 15))).toBe(
      'as of 11:15 · 45 min ago'
    );
  });

  it('stale ago: hours under 48h', () => {
    expect(stale(new Date(2026, 10, 18, 5, 0))).toBe(
      'as of Wed 05:00 · 31h ago'
    );
  });

  it('stale ago: days', () => {
    expect(stale(new Date(2026, 10, 14, 12, 0))).toBe(
      'as of Sat 12:00 · 5d ago'
    );
  });

  it('renders a future asOf as just now', () => {
    const { el } = mount({
      label: 'A',
      content: 'a',
      state: 'stale',
      asOf: new Date(2026, 10, 19, 12, 5),
      now,
    });
    expect(stamp(el).textContent).toBe('as of 12:05 · just now');
  });

  it('rounds at the boundaries like the design', () => {
    const at = (minAgo: number) => new Date(NOW.getTime() - minAgo * 60000);
    expect(stale(at(59.5))).toMatch(/· 1h ago$/);
    expect(stale(at(47.5 * 60))).toMatch(/· 2d ago$/);
  });

  it('does not append ago when not stale', () => {
    const { el } = mount({
      label: 'A',
      content: 'a',
      asOf: new Date(2026, 10, 19, 11, 0),
      now,
    });
    expect(stamp(el).textContent).toBe('as of 11:00');
  });
});

describe('<MetricFrame> reactivity', () => {
  it('follows state, sampleSize, asOf and message signals', () => {
    const state = signal<'ready' | 'loading' | 'stale' | 'error'>('loading');
    const sampleSize = signal<string | undefined>(undefined);
    const asOf = signal<Date | string | undefined>(undefined);
    const message = signal<string | undefined>(undefined);
    const { el } = mount({
      label: 'A',
      content: 'a',
      state: () => state(),
      sampleSize: () => sampleSize(),
      asOf: () => asOf(),
      message: () => message(),
      now,
    });
    expect(el.dataset.state).toBe('loading');
    expect(stamp(el).textContent).toBe('');
    expect(footer(el).hidden).toBe(true);

    sampleSize.set('n = 5');
    asOf.set(new Date(2026, 10, 19, 10, 0));
    state.set('ready');
    expect(el.dataset.state).toBe('ready');
    expect(body(el).getAttribute('aria-busy')).toBe('false');
    expect(sample(el).textContent).toBe('n = 5');
    expect(stamp(el).textContent).toBe('as of 10:00');

    state.set('stale');
    message.set('Behind');
    expect(tag(el).textContent).toBe('Stale');
    expect(notice(el).textContent).toBe('Behind');
    expect(stamp(el).textContent).toBe('as of 10:00 · 2h ago');

    asOf.set(undefined);
    state.set('error');
    expect(tag(el).textContent).toBe('Could not load');
    expect(stamp(el).textContent).toBe('');
    expect(stamp(el).hasAttribute('datetime')).toBe(false);
    expect(footer(el).hidden).toBe(true);

    // Back to ready with a sample but no time: the line returns with the sample.
    state.set('ready');
    expect(footer(el).hidden).toBe(false);
    expect(sample(el).textContent).toBe('n = 5');
    sampleSize.set(undefined);
    expect(footer(el).hidden).toBe(true);
  });

  it('stops reacting after destroy and destroy is idempotent', () => {
    const state = signal<'ready' | 'loading'>('ready');
    const { el, destroy } = mount({
      label: 'A',
      content: 'a',
      state: () => state(),
    });
    destroy();
    expect(() => state.set('loading')).not.toThrow();
    expect(el.dataset.state).toBe('ready');
    expect(() => destroy()).not.toThrow();
  });
});

describe('<MetricFrame> ticking clock', () => {
  it('tracks a `now` that reads a signal, with static state and asOf', () => {
    const tick = signal(NOW);
    const { el } = mount({
      label: 'A',
      content: 'a',
      state: 'stale',
      asOf: new Date(2026, 10, 19, 11, 48),
      now: () => tick(),
    });
    expect(stamp(el).textContent).toBe('as of 11:48 · 12 min ago');
    tick.set(new Date(2026, 10, 19, 14, 0));
    expect(stamp(el).textContent).toBe('as of 11:48 · 2h ago');
  });

  it('adds the weekday after midnight', () => {
    const tick = signal(new Date(2026, 10, 19, 23, 55));
    const { el } = mount({
      label: 'A',
      content: 'a',
      asOf: new Date(2026, 10, 19, 23, 50),
      now: () => tick(),
    });
    expect(stamp(el).textContent).toBe('as of 23:50');
    tick.set(new Date(2026, 10, 20, 0, 5));
    expect(stamp(el).textContent).toBe('as of Thu 23:50');
  });

  it('stops reading the clock after destroy', () => {
    const tick = signal(NOW);
    const read = vi.fn(() => tick());
    const { destroy } = mount({
      label: 'A',
      content: 'a',
      asOf: NOW,
      now: read,
    });
    destroy();
    read.mockClear();
    tick.set(new Date(2026, 10, 19, 13, 0));
    expect(read).not.toHaveBeenCalled();
  });
});

describe('<MetricFrame> inside batch()', () => {
  it('waits for the batch before reading reactive props', () => {
    const model = signal<{ state: MetricState } | undefined>(undefined);
    let el: HTMLElement | undefined;
    expect(() =>
      batch(() => {
        el = mount({
          label: 'A',
          content: 'a',
          state: () => model()!.state,
          now,
        }).el;
        model.set({ state: 'stale' });
      })
    ).not.toThrow();
    expect(el!.dataset.state).toBe('stale');
  });

  it('leaves no live effect when the first paint throws', () => {
    const tick = signal(NOW);
    let calls = 0;
    const clock = () => {
      calls++;
      const t = tick();
      if (calls === 1) throw new Error('clock');
      return t;
    };
    expect(() =>
      batch(() => {
        MetricFrame({ label: 'A', content: 'a', asOf: NOW, now: clock });
      })
    ).toThrow('clock');
    const after = calls;
    tick.set(new Date(2026, 10, 19, 13, 0));
    expect(calls).toBe(after);
  });

  it('is complete when it returns, before the batch ends', () => {
    batch(() => {
      const { el } = mount({
        label: 'A',
        content: 'a',
        state: 'loading',
        asOf: NOW,
        now,
      });
      expect(el.dataset.state).toBe('loading');
      expect(body(el).getAttribute('aria-busy')).toBe('true');
    });
  });

  it('shows the stamp before the batch ends', () => {
    batch(() => {
      const { el } = mount({ label: 'A', content: 'a', asOf: NOW, now });
      expect(stamp(el).textContent).toBe('as of 12:00');
    });
  });
});

describe('<MetricFrame> numbers from a data binding', () => {
  it('renders a numeric sampleSize', () => {
    const { el } = mount({
      label: 'A',
      content: 'a',
      sampleSize: 12 as unknown as string,
    });
    expect(sample(el).textContent).toBe('12');
    expect(footer(el).hidden).toBe(false);
  });

  it('renders a numeric sampleSize of 0 rather than hiding it', () => {
    const { el } = mount({
      label: 'A',
      content: 'a',
      sampleSize: () => 0 as unknown as string,
    });
    expect(sample(el).textContent).toBe('0');
  });

  it.each([
    ['false', false],
    ['NaN', NaN],
    ['Infinity', Infinity],
    ['an object', {}],
  ])('treats %s as an unset sampleSize', (_name, value) => {
    const { el } = mount({
      label: 'A',
      content: 'a',
      sampleSize: value as unknown as string,
    });
    expect(sample(el).textContent).toBe('');
    expect(footer(el).hidden).toBe(true);
  });

  it('treats a non-numeric, non-string message as unset', () => {
    const { el } = mount({
      label: 'A',
      state: 'error',
      message: {} as unknown as string,
    });
    expect(notice(el).textContent).toBe('');
    expect(live(el).textContent).toBe('Could not load');
  });

  it('renders a numeric entry in messages', () => {
    const { el } = mount({
      label: 'A',
      state: 'empty',
      message: 'fallback',
      messages: { empty: 5 as unknown as string },
    });
    expect(notice(el).textContent).toBe('5');
  });

  it('renders a numeric message in the notice and the live region', () => {
    const { el } = mount({
      label: 'A',
      state: 'error',
      message: 5 as unknown as string,
    });
    expect(notice(el).textContent).toBe('5');
    expect(live(el).textContent).toBe('Could not load: 5');
  });
});

describe('<MetricFrame> content', () => {
  it('inserts a string as text, never HTML', () => {
    const { el } = mount({ label: 'A', content: '<b>bold</b>' });
    expect(body(el).textContent).toBe('<b>bold</b>');
    expect(body(el).querySelector('b')).toBeNull();
  });

  it('appends a Node', () => {
    const span = document.createElement('span');
    span.textContent = 'node';
    const { el } = mount({ label: 'A', content: span });
    expect(body(el).firstElementChild).toBe(span);
  });

  it('appends a Node created by another window', () => {
    const iframe = document.createElement('iframe');
    document.body.appendChild(iframe);
    const widget = iframe.contentDocument!.createElement('strong');
    widget.textContent = 'iframe widget';
    expect(widget instanceof Node).toBe(false);
    const { el } = mount({ label: 'A', content: widget });
    expect(body(el).textContent).toBe('iframe widget');
  });

  it('does not mistake a node look-alike for a Node', () => {
    const fake = { nodeType: 1, nodeName: 'SPAN', cloneNode: () => fake };
    const { el } = mount({ label: 'A', content: fake as unknown as Node });
    expect(body(el).childNodes).toHaveLength(0);
  });

  it('mounts { el, destroy } and destroys it with the frame', () => {
    const inner = document.createElement('div');
    const innerDestroy = vi.fn();
    const { el, destroy } = mount({
      label: 'A',
      content: { el: inner, destroy: innerDestroy },
    });
    expect(body(el).firstElementChild).toBe(inner);
    destroy();
    destroy();
    expect(innerDestroy).toHaveBeenCalledTimes(1);
  });

  it('stops inner effects after destroy', () => {
    const sampleSize = signal<string | undefined>('n = 1');
    const message = signal<string | undefined>('one');
    const { el, destroy } = mount({
      label: 'A',
      content: 'a',
      sampleSize: () => sampleSize(),
      message: () => message(),
    });
    const sampleEl = sample(el);
    const noticeEl = notice(el);
    destroy();
    sampleSize.set('n = 2');
    message.set('two');
    expect(sampleEl.textContent).not.toBe('n = 2');
    expect(noticeEl.textContent).not.toBe('two');
  });

  it('accepts { el } without destroy', () => {
    const { destroy } = mount({
      label: 'A',
      content: { el: document.createElement('i') },
    });
    expect(() => destroy()).not.toThrow();
  });
});

describe('<MetricFrame> projected children', () => {
  const g = globalThis as Record<string, unknown>;
  const textNode = (textContent: string): PithyNode => ({
    type: 'text',
    textContent,
    nodeId: 'mf-t1',
  });
  const withChildren = <T>(fn: () => T): T => {
    const prev = g.__pithyComponentContext;
    g.__pithyComponentContext = {
      __childAstNodes: [
        {
          type: 'element',
          tagName: 'span',
          nodeId: 'mf-s1',
          attrs: {},
          children: [textNode('projected')],
        } as PithyNode,
      ],
    };
    try {
      return fn();
    } finally {
      g.__pithyComponentContext = prev;
    }
  };

  it('renders projected children in the body when no content is given', () => {
    const { el } = withChildren(() => mount({ label: 'A' }));
    expect(body(el).textContent).toBe('projected');
    expect(q(el, 'h3').textContent).toBe('A');
    expect(g.__pithyComponentContext).toBeUndefined();
  });

  it('prefers content, destroying the unused projection at once', () => {
    projections.length = 0;
    const { el } = withChildren(() => mount({ label: 'A', content: 'prop' }));
    expect(body(el).textContent).toBe('prop');
    expect(projections).toHaveLength(1);
    expect(projections[0]).toHaveBeenCalledTimes(1);
  });

  it('destroys rendered projected children with the frame', () => {
    projections.length = 0;
    const { destroy } = withChildren(() => mount({ label: 'A' }));
    expect(projections[0]).not.toHaveBeenCalled();
    destroy();
    expect(projections[0]).toHaveBeenCalledTimes(1);
  });

  it('renders projected children when content is null', () => {
    const { el } = withChildren(() =>
      mount({ label: 'A', content: null as unknown as undefined })
    );
    expect(body(el).textContent).toBe('projected');
  });

  it('leaves a childless ambient context untouched', () => {
    const ctx = { __childAstNodes: [], scope: 1 };
    const prev = g.__pithyComponentContext;
    g.__pithyComponentContext = ctx;
    try {
      mount({ label: 'A', content: 'x' });
      expect(g.__pithyComponentContext).toBe(ctx);
    } finally {
      g.__pithyComponentContext = prev;
    }
  });
});

describe('<MetricFrame> a11y', () => {
  const states = [
    ['ready', {}],
    ['empty', { message: 'No sessions yet' }],
    ['error', { message: 'Timed out' }],
    ['stale', { message: 'Behind', asOf: new Date(2026, 10, 18, 5, 0) }],
  ] as const;
  for (const [state, extra] of states) {
    it(`has no axe violations when ${state}`, async () => {
      const { main } = mount({
        label: 'Median response',
        content: 'Body',
        sampleSize: 'n = 9',
        state,
        now,
        ...extra,
      });
      await expectNoA11yViolations(main);
    });
  }
});
