// @vitest-environment jsdom
import { describe, it, expect, afterEach, vi } from 'vitest';

const parts = vi.hoisted(() => ({
  destroyed: [] as string[],
  badges: [] as string[],
  throwOnTextDestroy: false,
}));
vi.mock('../src/atoms/content/badge/Badge', async importOriginal => {
  const mod =
    await importOriginal<typeof import('../src/atoms/content/badge/Badge')>();
  return {
    ...mod,
    Badge: (props: Parameters<typeof mod.Badge>[0]) => {
      const real = mod.Badge(props);
      return {
        el: real.el,
        destroy: () => {
          real.destroy();
          parts.badges.push(props?.dot ? 'dot' : 'word');
        },
      };
    },
  };
});
vi.mock('../src/atoms/content/text/Text', async importOriginal => {
  const mod =
    await importOriginal<typeof import('../src/atoms/content/text/Text')>();
  return {
    ...mod,
    Text: (props: Parameters<typeof mod.Text>[0]) => {
      const real = mod.Text(props);
      return {
        el: real.el,
        destroy: () => {
          real.destroy();
          parts.destroyed.push(String(props?.class));
          if (parts.throwOnTextDestroy) throw new Error('text teardown');
        },
      };
    },
  };
});
import { axe } from 'vitest-axe';
import { batch, signal } from '@pithyjs/signals';
import {
  SourceStatusList,
  SOURCE_STATUSES,
  type SourceStatus,
  type SourceStatusListProps,
} from '../src/atoms/data/source-status-list/SourceStatusList';
import { expectNoA11yViolations } from './helpers/a11y';

const destroyers: Array<() => void> = [];

// Mounted inside <main> so axe's region rule is satisfied.
function mount(props: SourceStatusListProps) {
  const main = document.createElement('main');
  const result = SourceStatusList(props);
  main.appendChild(result.el);
  document.body.appendChild(main);
  destroyers.push(result.destroy, () => main.remove());
  return { ...result, main };
}

afterEach(() => {
  while (destroyers.length) destroyers.pop()!();
  document.body.innerHTML = '';
  parts.destroyed.length = 0;
  parts.badges.length = 0;
  vi.restoreAllMocks();
});

const q = (el: Element, sel: string) => el.querySelector<HTMLElement>(sel);
const rows = (el: Element) =>
  Array.from(el.querySelectorAll<HTMLElement>('li.ui-source-status-row'));

const NOW = new Date(2026, 10, 19, 12, 0);
const now = () => NOW;
const EVENT = new Date(2026, 10, 19, 11, 48);

const src = (over: Partial<SourceStatus> = {}): SourceStatus => ({
  id: 'web',
  name: 'Web tracker',
  status: 'live',
  lastEventAt: EVENT,
  count24h: 1204,
  ...over,
});

describe('<SourceStatusList> rows', () => {
  // @codex:example pithy.ui-kit.source-status-list
  it('renders name, status word, last event and count per source', () => {
    const { el } = mount({ sources: [src()], now });
    expect(el.tagName).toBe('UL');
    expect(el.classList.contains('ui-source-status')).toBe(true);
    const [row] = rows(el);
    expect(row.dataset.sourceId).toBe('web');
    expect(row.dataset.status).toBe('live');
    expect(q(row, '.ui-source-status-name')!.textContent).toBe('Web tracker');
    expect(q(row, '.ui-source-status-word')!.textContent).toBe('Live');
    expect(q(row, '.ui-source-status-last')!.textContent).toBe(
      '11:48 · 12 min ago'
    );
    expect(q(row, '.ui-source-status-count')!.textContent).toBe('1204 in 24h');
  });

  it('renders one row per source in order', () => {
    const { el } = mount({
      sources: [src({ id: 'a' }), src({ id: 'b' }), src({ id: 'c' })],
      now,
    });
    expect(rows(el).map(r => r.dataset.sourceId)).toEqual(['a', 'b', 'c']);
  });

  it('renders an empty list for no sources', () => {
    const { el } = mount({ sources: [], now });
    expect(rows(el)).toHaveLength(0);
  });

  it('exports the status vocabulary', () => {
    expect(SOURCE_STATUSES).toEqual([
      'live',
      'quiet',
      'silent',
      'down',
      'unknown',
    ]);
  });

  it('keeps list semantics and names the list only when given a label', () => {
    const bare = mount({ sources: [] }).el;
    expect(bare.getAttribute('role')).toBe('list');
    expect(bare.hasAttribute('aria-label')).toBe(false);
    expect(
      mount({ sources: [], label: '  ' }).el.hasAttribute('aria-label')
    ).toBe(false);
    expect(
      mount({ sources: [], label: 'Gateways' }).el.getAttribute('aria-label')
    ).toBe('Gateways');
  });

  it('sets id on the list', () => {
    expect(mount({ sources: [], id: 'health' }).el.id).toBe('health');
  });

  it('inserts the name as text and keeps it as the title', () => {
    const { el } = mount({ sources: [src({ name: '<b>x</b> & y' })], now });
    const name = q(el, '.ui-source-status-name')!;
    expect(name.textContent).toBe('<b>x</b> & y');
    expect(name.querySelector('b')).toBeNull();
    expect(name.title).toBe('<b>x</b> & y');
  });
});

describe('<SourceStatusList> status', () => {
  it.each([
    ['live', 'success', 'Live'],
    ['quiet', 'warning', 'Quiet'],
    ['silent', 'danger', 'Silent'],
    ['down', 'danger', 'Down'],
    ['unknown', 'secondary', 'Unknown'],
  ] as const)('maps %s to %s and prints "%s"', (status, color, word) => {
    const { el } = mount({ sources: [src({ status })], now });
    const [row] = rows(el);
    expect(row.dataset.status).toBe(status);
    const badge = q(row, '.ui-source-status-word')!;
    expect(badge.getAttribute('data-color')).toBe(color);
    expect(badge.getAttribute('data-variant')).toBe('subtle');
    expect(badge.textContent).toBe(word);
    expect(q(row, '.ui-source-status-dot')!.getAttribute('data-color')).toBe(
      color
    );
  });

  it('pulses the dot only for live', () => {
    const { el } = mount({
      sources: [src({ id: 'a' }), src({ id: 'b', status: 'quiet' })],
      now,
    });
    const [a, b] = rows(el).map(r => q(r, '.ui-source-status-dot')!);
    expect(a.classList.contains('ui-badge-pulse')).toBe(true);
    expect(b.classList.contains('ui-badge-pulse')).toBe(false);
  });

  it('overrides the printed words with statusLabels', () => {
    const { el } = mount({
      sources: [src(), src({ id: 'u', status: 'unknown' })],
      statusLabels: { live: 'Active', unknown: 'Waiting' },
      now,
    });
    const words = rows(el).map(
      r => q(r, '.ui-source-status-word')!.textContent
    );
    expect(words).toEqual(['Active', 'Waiting']);
  });

  it('keeps the default word for a status statusLabels omits', () => {
    const { el } = mount({
      sources: [src({ status: 'quiet' })],
      statusLabels: { live: 'Active' },
      now,
    });
    expect(q(el, '.ui-source-status-word')!.textContent).toBe('Quiet');
  });

  it('renders the dot as decorative, not a live region', () => {
    const { el } = mount({ sources: [src()], now });
    const dot = q(el, '.ui-source-status-dot')!;
    expect(dot.getAttribute('role')).toBeNull();
    expect(dot.getAttribute('aria-label')).toBeNull();
    expect(dot.getAttribute('aria-hidden')).toBe('true');
    expect(el.querySelector('[role="status"]')).toBeNull();
  });

  it('falls back to unknown for an invalid status, warning once', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { el } = mount({
      sources: [
        src({ id: 'a', status: 'bogus' as never }),
        src({ id: 'b', status: 'nope' as never }),
      ],
      now,
    });
    for (const r of rows(el)) {
      expect(r.dataset.status).toBe('unknown');
      expect(q(r, '.ui-source-status-word')!.textContent).toBe('Unknown');
    }
    const ours = warn.mock.calls.filter(c =>
      String(c[0]).includes('[<SourceStatusList>]')
    );
    expect(ours).toHaveLength(1);
    expect(String(ours[0][0])).toContain('"bogus"');
  });
});

describe('<SourceStatusList> bad entries', () => {
  it('skips null and non-object entries, warning once', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { el } = mount({
      sources: [null, src({ id: 'a' }), undefined, 'x'] as never,
      now,
    });
    expect(rows(el).map(r => r.dataset.sourceId)).toEqual(['a']);
    const ours = warn.mock.calls.filter(c =>
      String(c[0]).includes('[<SourceStatusList>]')
    );
    expect(ours).toHaveLength(1);
  });

  it.each([
    ['an object', {}],
    ['a gateway error', { error: 'timeout' }],
    ['a string', 'web'],
    ['a number', 3],
  ])('renders no rows for %s instead of throwing, warning once', (_, value) => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const s = signal<unknown>(value);
    const { el } = mount({ sources: s as never, now });
    expect(rows(el)).toHaveLength(0);
    expect(() => s.set({ again: true })).not.toThrow();
    const ours = warn.mock.calls.filter(c =>
      String(c[0]).includes('Invalid sources')
    );
    expect(ours).toHaveLength(1);
    s.set([src()]);
    expect(rows(el)).toHaveLength(1);
  });

  it('renders no rows and no warning for null or undefined', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { el } = mount({ sources: null as never, now });
    expect(rows(el)).toHaveLength(0);
    expect(warn).not.toHaveBeenCalled();
  });

  it('writes no data-source-id for a source without an id', () => {
    const { el } = mount({
      sources: [src({ id: undefined as never }), src({ id: '' })],
      now,
    });
    expect(rows(el)).toHaveLength(2);
    for (const r of rows(el))
      expect(r.hasAttribute('data-source-id')).toBe(false);
  });
});

describe('<SourceStatusList> clock', () => {
  it('keeps the row, its badges and its time node across a tick, updating the text', () => {
    const tick = signal(NOW);
    const { el } = mount({ sources: [src()], now: () => tick() });
    const row = q(el, '[data-source-id="web"]')!;
    const time = q(el, '.ui-source-status-last')!;
    parts.destroyed.length = 0;
    parts.badges.length = 0;
    tick.set(new Date(2026, 10, 19, 12, 1));
    expect(q(el, '[data-source-id="web"]')).toBe(row);
    expect(q(el, '.ui-source-status-last')).toBe(time);
    expect(time.textContent).toBe('11:48 · 13 min ago');
    expect(parts.destroyed).toHaveLength(0);
    expect(parts.badges).toHaveLength(0);
  });

  it('waits for the batch before reading reactive sources', () => {
    const model = signal<{ rows: SourceStatus[] } | undefined>(undefined);
    let el: HTMLElement | undefined;
    expect(() =>
      batch(() => {
        el = mount({ sources: () => model()!.rows, now }).el as HTMLElement;
        model.set({ rows: [src({ id: 'web' })] });
      })
    ).not.toThrow();
    expect(el!.querySelectorAll('li')).toHaveLength(1);
  });

  it('tracks a `now` that reads a signal, with static sources', () => {
    const tick = signal(NOW);
    const { el } = mount({
      sources: [src({ lastEventAt: new Date(2026, 10, 19, 11, 48) })],
      now: () => tick(),
    });
    const last = () => q(el, '.ui-source-status-last')!.textContent;
    expect(last()).toBe('11:48 · 12 min ago');
    tick.set(new Date(2026, 10, 19, 14, 0));
    expect(last()).toBe('11:48 · 2h ago');
  });

  it('keeps a row whose text did not change across a tick', () => {
    const tick = signal(NOW);
    const { el } = mount({
      sources: [src({ id: 'quiet', lastEventAt: null, responseTimeMs: 5 })],
      now: () => tick(),
    });
    const row = q(el, '[data-source-id="quiet"]');
    tick.set(new Date(2026, 10, 19, 14, 0));
    expect(q(el, '[data-source-id="quiet"]')).toBe(row);
  });

  it('renders its rows before a surrounding batch ends', () => {
    let el: HTMLElement | undefined;
    batch(() => {
      el = mount({ sources: [src({ id: 'web' })], now }).el as HTMLElement;
      expect(el.querySelectorAll('li')).toHaveLength(1);
    });
    expect(el!.querySelectorAll('li')).toHaveLength(1);
  });
});

describe('<SourceStatusList> last event', () => {
  it('renders a Date as a <time> with its ISO datetime', () => {
    const { el } = mount({ sources: [src()], now });
    const last = q(el, '.ui-source-status-last')!;
    expect(last.tagName).toBe('TIME');
    expect(last.getAttribute('datetime')).toBe(EVENT.toISOString());
  });

  it('accepts an ISO string', () => {
    const { el } = mount({
      sources: [src({ lastEventAt: EVENT.toISOString() })],
      now,
    });
    const last = q(el, '.ui-source-status-last')!;
    expect(last.tagName).toBe('TIME');
    expect(last.textContent).toBe('11:48 · 12 min ago');
    expect(last.getAttribute('datetime')).toBe(EVENT.toISOString());
  });

  it.each([
    ['null', null],
    ['undefined', undefined],
    ['empty string', ''],
  ])('prints "never" for %s', (_name, lastEventAt) => {
    const { el } = mount({ sources: [src({ lastEventAt })], now });
    const last = q(el, '.ui-source-status-last')!;
    expect(last.textContent).toBe('never');
    expect(last.tagName).toBe('SPAN');
    expect(last.hasAttribute('datetime')).toBe(false);
  });

  it.each([
    ['unparsable string', 'not a date'],
    ['date alone', '2026-11-08'],
    ['invalid Date', new Date(NaN)],
  ])(
    'prints no "never" for a present but unreadable %s',
    (_name, lastEventAt) => {
      const { el } = mount({ sources: [src({ lastEventAt })], now });
      expect(q(el, '.ui-source-status-last')).toBeNull();
    }
  );

  it('reads a time further ahead than the skew allowance as "in"', () => {
    const { el } = mount({
      sources: [src({ lastEventAt: new Date(2026, 10, 25, 13, 0) })],
      now,
    });
    expect(q(el, '.ui-source-status-last')!.textContent).toBe(
      '25 Nov 13:00 · in 6d'
    );
  });

  it('still reads a few minutes ahead as just now', () => {
    const { el } = mount({
      sources: [src({ lastEventAt: new Date(2026, 10, 19, 12, 4) })],
      now,
    });
    expect(q(el, '.ui-source-status-last')!.textContent).toBe(
      '12:04 · just now'
    );
  });

  it('accepts a Date from another realm', () => {
    const iframe = document.createElement('iframe');
    document.body.appendChild(iframe);
    const foreign = new (
      iframe.contentWindow as unknown as { Date: typeof Date }
    ).Date(EVENT.getTime());
    const { el } = mount({ sources: [src({ lastEventAt: foreign })], now });
    expect(q(el, '.ui-source-status-last')!.tagName).toBe('TIME');
  });
});

describe('<SourceStatusList> count', () => {
  it('omits the count cell when absent', () => {
    const { el } = mount({
      sources: [src({ count24h: undefined })],
      now,
    });
    expect(q(el, '.ui-source-status-count')).toBeNull();
  });

  it('renders a zero count', () => {
    const { el } = mount({ sources: [src({ count24h: 0 })], now });
    expect(q(el, '.ui-source-status-count')!.textContent).toBe('0 in 24h');
  });

  it.each([
    ['negative', -1],
    ['NaN', NaN],
    ['Infinity', Infinity],
  ])('omits a %s count and warns once', (_name, count24h) => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { el } = mount({
      sources: [src({ id: 'a', count24h }), src({ id: 'b', count24h })],
      now,
    });
    expect(q(el, '.ui-source-status-count')).toBeNull();
    const ours = warn.mock.calls.filter(c =>
      String(c[0]).includes('[<SourceStatusList>]')
    );
    expect(ours).toHaveLength(1);
  });
});

describe('<SourceStatusList> response time', () => {
  it('prints the response time after the status word, muted', () => {
    const { el } = mount({
      sources: [src({ responseTimeMs: 212, lastEventAt: undefined })],
      now,
    });
    const time = q(el, '.ui-source-status-time')!;
    expect(time.textContent).toBe('Response time 212 ms milliseconds');
    expect(time.getAttribute('data-color')).toBe('text-muted');
    // Read as "Response time 212 milliseconds"; seen as "212 ms".
    const hidden = Array.from(
      time.querySelectorAll('.ui-source-status-time-label')
    ).map(n => n.textContent);
    expect(hidden).toEqual(['Response time ', ' milliseconds']);
    const unit = q(time, '[aria-hidden="true"]')!;
    expect(unit.textContent).toBe('ms');
    expect(time.querySelector('abbr')).toBeNull();
    const meta = q(el, '.ui-source-status-meta')!;
    const word = q(el, '.ui-source-status-word')!;
    expect(Array.from(meta.children).indexOf(time)).toBe(
      Array.from(meta.children).indexOf(word) + 1
    );
  });

  it('rounds to whole milliseconds and prints a zero', () => {
    const { el } = mount({
      sources: [
        src({ id: 'a', responseTimeMs: 0 }),
        src({ id: 'b', responseTimeMs: 41.6 }),
      ],
      now,
    });
    expect(
      Array.from(el.querySelectorAll('.ui-source-status-time')).map(
        n => n.textContent
      )
    ).toEqual([
      'Response time 0 ms milliseconds',
      'Response time 42 ms milliseconds',
    ]);
  });

  it('prints no "never" for a timed row without a last event', () => {
    const { el } = mount({
      sources: [
        src({ id: 'probe', responseTimeMs: 212, lastEventAt: undefined }),
        src({ id: 'feed', lastEventAt: undefined }),
      ],
      now,
    });
    const [probe, feed] = rows(el);
    expect(q(probe, '.ui-source-status-last')).toBeNull();
    expect(q(feed, '.ui-source-status-last')!.textContent).toBe('never');
  });

  it('prints no "never" for an unknown row without a last event', () => {
    // Unknown is unmeasured, not proof that nothing happened.
    const { el } = mount({
      sources: [
        src({ id: 'probe', status: 'unknown', lastEventAt: undefined }),
        src({ id: 'old', status: 'unknown' }),
      ],
      now,
    });
    const [probe, old] = rows(el);
    expect(q(probe, '.ui-source-status-last')).toBeNull();
    expect(q(probe, '.ui-source-status-word')!.textContent).toBe('Unknown');
    expect(q(old, '.ui-source-status-last')!.textContent).toBe(
      '11:48 · 12 min ago'
    );
  });

  it('keeps the last event beside a response time when both are given', () => {
    const { el } = mount({ sources: [src({ responseTimeMs: 5 })], now });
    expect(q(el, '.ui-source-status-last')!.textContent).toBe(
      '11:48 · 12 min ago'
    );
    expect(q(el, '.ui-source-status-time')!.textContent).toContain('5 ms');
  });

  it.each([
    ['negative', -1],
    ['NaN', NaN],
    ['a string', '12' as unknown as number],
  ])('omits a %s response time and warns once', (_name, responseTimeMs) => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { el } = mount({
      sources: [
        src({ id: 'a', responseTimeMs }),
        src({ id: 'b', responseTimeMs }),
      ],
      now,
    });
    expect(q(el, '.ui-source-status-time')).toBeNull();
    const ours = warn.mock.calls.filter(c =>
      String(c[0]).includes('[<SourceStatusList>] Invalid responseTimeMs')
    );
    expect(ours).toHaveLength(1);
  });

  it('rebuilds a row whose response time changed', () => {
    const sources = signal<SourceStatus[]>([src({ responseTimeMs: 10 })]);
    const { el } = mount({ sources, now });
    const before = rows(el)[0];
    sources.set([src({ responseTimeMs: 12 })]);
    expect(rows(el)[0]).not.toBe(before);
    expect(q(el, '.ui-source-status-time')!.textContent).toContain('12 ms');
  });
});

describe('<SourceStatusList> reactivity', () => {
  it('adds, removes and changes rows with the sources', () => {
    const s = signal<SourceStatus[]>([src({ id: 'a' })]);
    const { el } = mount({ sources: s, now });
    expect(rows(el)).toHaveLength(1);

    s.set([src({ id: 'a' }), src({ id: 'b', name: 'Mobile' })]);
    expect(rows(el).map(r => r.dataset.sourceId)).toEqual(['a', 'b']);

    s.set([src({ id: 'b', name: 'Mobile', status: 'silent' })]);
    expect(rows(el)).toHaveLength(1);
    expect(rows(el)[0].dataset.status).toBe('silent');
    expect(q(el, '.ui-source-status-word')!.textContent).toBe('Silent');

    s.set([]);
    expect(rows(el)).toHaveLength(0);
  });

  it('destroys the previous rows parts on rebuild', () => {
    const s = signal<SourceStatus[]>([src()]);
    const { el } = mount({ sources: s, now });
    const old = rows(el)[0];
    expect(parts.destroyed).toEqual([]);
    s.set([src({ name: 'Renamed' })]);
    expect(old.isConnected).toBe(false);
    // name, last and count Text parts of the old row.
    expect(parts.destroyed).toHaveLength(3);
    expect(q(el, '.ui-source-status-name')!.textContent).toBe('Renamed');
  });

  it('reads now() again on each rebuild', () => {
    let t = NOW;
    const clock = vi.fn(() => t);
    const s = signal<SourceStatus[]>([src()]);
    const { el } = mount({ sources: s, now: clock });
    expect(q(el, '.ui-source-status-last')!.textContent).toBe(
      '11:48 · 12 min ago'
    );
    t = new Date(2026, 10, 19, 12, 30);
    s.set([src()]);
    expect(q(el, '.ui-source-status-last')!.textContent).toBe(
      '11:48 · 42 min ago'
    );
    expect(clock).toHaveBeenCalledTimes(2);
  });

  it('keeps an unchanged row in place and rebuilds only the changed one', () => {
    const s = signal<SourceStatus[]>([src({ id: 'a' }), src({ id: 'b' })]);
    const { el } = mount({ sources: s, now });
    const [a, b] = rows(el);
    s.set([src({ id: 'a' }), src({ id: 'b', status: 'silent' })]);
    const [a2, b2] = rows(el);
    expect(a2).toBe(a);
    expect(b2).not.toBe(b);
    expect(b.isConnected).toBe(false);
    expect(b2.dataset.status).toBe('silent');
    // Only b's name, last and count were torn down.
    expect(parts.destroyed).toHaveLength(3);
  });

  it('reorders kept rows by id without rebuilding them', () => {
    const s = signal<SourceStatus[]>([src({ id: 'a' }), src({ id: 'b' })]);
    const { el } = mount({ sources: s, now });
    const [a, b] = rows(el);
    s.set([src({ id: 'b' }), src({ id: 'a' })]);
    expect(rows(el)).toEqual([b, a]);
    expect(parts.destroyed).toHaveLength(0);
  });

  it('keys repeated or missing ids by position', () => {
    const s = signal<SourceStatus[]>([
      src({ id: 'a' }),
      src({ id: 'a', name: 'Twin' }),
      src({ id: '' }),
    ]);
    const { el } = mount({ sources: s, now });
    expect(
      rows(el).map(r => r.querySelector('.ui-source-status-name')!.textContent)
    ).toEqual(['Web tracker', 'Twin', 'Web tracker']);
    s.set([src({ id: 'a' }), src({ id: 'a', name: 'Twin' }), src({ id: '' })]);
    expect(rows(el)).toHaveLength(3);
    expect(parts.destroyed).toHaveLength(0);
  });

  it('keeps a row whose only change is the ago text, updating it in place', () => {
    let t = NOW;
    const s = signal<SourceStatus[]>([src()]);
    const { el } = mount({ sources: s, now: () => t });
    const first = rows(el)[0];
    t = new Date(2026, 10, 19, 12, 5);
    s.set([src()]);
    expect(rows(el)[0]).toBe(first);
    expect(q(el, '.ui-source-status-last')!.textContent).toBe(
      '11:48 · 17 min ago'
    );
  });

  it('updates once per tick of a signal that now() reads', () => {
    const tick = signal(NOW);
    const read = vi.fn(() => [src()]);
    mount({ sources: read, now: () => tick() });
    expect(read).toHaveBeenCalledTimes(1);
    tick.set(new Date(2026, 10, 19, 13, 0));
    expect(read).toHaveBeenCalledTimes(2);
  });

  it('builds its rows once outside a batch', () => {
    const clock = vi.fn(now);
    mount({ sources: [src()], now: clock });
    expect(clock).toHaveBeenCalledTimes(1);
  });

  it('accepts a plain accessor', () => {
    const { el } = mount({ sources: () => [src(), src({ id: 'b' })], now });
    expect(rows(el)).toHaveLength(2);
  });
});

describe('<SourceStatusList> destroy', () => {
  it('is idempotent and stops updates', () => {
    const s = signal<SourceStatus[]>([src()]);
    const read = vi.fn(() => s());
    const { el, destroy } = mount({ sources: read, now });
    destroy();
    expect(() => destroy()).not.toThrow();
    read.mockClear();
    s.set([src({ id: 'z' }), src({ id: 'y' })]);
    expect(read).not.toHaveBeenCalled();
    expect(el.children).toHaveLength(0);
  });

  it('disposes every row part', () => {
    const { destroy } = mount({
      sources: [src({ id: 'a' }), src({ id: 'b' })],
      now,
    });
    destroy();
    expect(parts.destroyed).toHaveLength(6);
    expect(parts.badges.sort()).toEqual(['dot', 'dot', 'word', 'word']);
  });

  it('still tears down every part when a disposer throws', () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const s = signal<SourceStatus[]>([src({ id: 'a' }), src({ id: 'b' })]);
    const { el, destroy } = mount({ sources: s, now });
    parts.throwOnTextDestroy = true;
    try {
      expect(() => destroy()).not.toThrow();
    } finally {
      parts.throwOnTextDestroy = false;
    }
    expect(error).toHaveBeenCalled();
    expect(parts.destroyed).toHaveLength(6);
    expect(el.children).toHaveLength(0);
    s.set([src({ id: 'c' })]);
    expect(rows(el)).toHaveLength(0);
  });
});

describe('<SourceStatusList> a11y', () => {
  it('has no axe violations and no prohibited-attr incompletes', async () => {
    const { main } = mount({
      sources: [
        src({ id: 'a' }),
        src({ id: 'b', status: 'quiet' }),
        src({ id: 'c', status: 'silent', lastEventAt: null }),
        src({ id: 'd', status: 'unknown', count24h: undefined }),
      ],
      now,
    });
    await expectNoA11yViolations(main);
    const results = await axe(main);
    expect(
      results.incomplete.filter(r => r.id === 'aria-prohibited-attr')
    ).toEqual([]);
  });

  it('has no axe violations when empty', async () => {
    const { main } = mount({ sources: [] });
    await expectNoA11yViolations(main);
  });
});
