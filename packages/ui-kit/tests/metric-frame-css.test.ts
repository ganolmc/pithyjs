// @vitest-environment jsdom
import { describe, it, expect, afterEach } from 'vitest';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import * as sass from 'sass';
import { signal } from '@pithyjs/signals';
import {
  METRIC_STATES,
  MetricFrame,
  type MetricState,
} from '../src/atoms/data/metric-frame/MetricFrame';
import { StatTile } from '../src/atoms/data/stat-tile/StatTile';

/** Resolve workspace `@pithyjs/*` imports to source, as the build does. */
const workspaceImporter: sass.FileImporter<'sync'> = {
  findFileUrl(url) {
    if (!url.startsWith('@pithyjs/')) return null;
    const rest = url.slice('@pithyjs/'.length);
    const slash = rest.indexOf('/');
    const pkg = slash === -1 ? rest : rest.slice(0, slash);
    const sub = slash === -1 ? '' : rest.slice(slash);
    const roots: Record<string, string> = {
      'design-system': '../../design-system/src',
      'ui-kit': '../src',
    };
    const root = roots[pkg];
    if (!root) return null;
    // Global URL: `node:url`'s class is another realm's under vitest.
    return new URL(pathToFileURL(path.resolve(__dirname, root + sub)).href);
  },
};

const compile = (file: string) =>
  sass.compile(path.resolve(__dirname, file), {
    importers: [workspaceImporter],
  }).css;
// The a11y utilities too, so a `u-sr-only` title would be hidden here as in an app.
const css =
  compile('../../design-system/src/a11y/styles/index.scss') +
  compile('../src/atoms/data/metric-frame/metric-frame.scss');

// The real stylesheet in a real cascade: DOM-only assertions pass even when
// CSS hides both copies of the label.
function mount(state: () => MetricState, message?: string) {
  const style = document.createElement('style');
  style.textContent = css;
  document.head.appendChild(style);
  const tile = StatTile({ label: 'Error rate', value: '2%', state, message });
  document.body.appendChild(tile.el);
  return () => {
    tile.destroy();
    tile.el.remove();
    style.remove();
  };
}

const title = () => document.querySelector<HTMLElement>('.ui-metric-frame h3')!;
const body = () =>
  document.querySelector<HTMLElement>('.ui-metric-frame-body')!;
const shown = (el: HTMLElement) => getComputedStyle(el).position !== 'absolute';
const bodyShown = () => getComputedStyle(body()).display !== 'none';

let cleanup: (() => void) | undefined;
afterEach(() => {
  cleanup?.();
  cleanup = undefined;
});

describe('MetricFrame labelHidden with the compiled stylesheet', () => {
  it.each(METRIC_STATES)(
    'keeps exactly one visible copy of the label in %s',
    state => {
      cleanup = mount(() => state);
      // Body visible → the widget prints the label; body hidden → the title must.
      expect(shown(title())).toBe(!bodyShown());
    }
  );

  it('shows the title once the state hides the body, and hides it again on recovery', () => {
    const state = signal<MetricState>('ready');
    cleanup = mount(() => state());
    expect(shown(title())).toBe(false);
    for (const s of ['loading', 'empty', 'error'] as const) {
      state.set(s);
      expect(bodyShown()).toBe(false);
      expect(shown(title())).toBe(true);
    }
    state.set('ready');
    expect(shown(title())).toBe(false);
  });
});

const head = () =>
  document.querySelector<HTMLElement>('.ui-metric-frame-head')!;
const tag = () =>
  document.querySelector<HTMLElement>('.ui-metric-frame-state')!;
const notice = () =>
  document.querySelector<HTMLElement>('.ui-metric-frame-notice')!;

describe('MetricFrame layout with the compiled stylesheet', () => {
  it('lets a long stale stamp wrap inside a narrow tile', () => {
    cleanup = mount(() => 'stale');
    const stampEl = document.querySelector<HTMLElement>(
      '.ui-metric-frame-asof'
    )!;
    expect(getComputedStyle(stampEl).whiteSpace).not.toBe('nowrap');
  });

  it('drops the empty sample item, keeping the stamp at the inline end', () => {
    cleanup = mount(() => 'stale');
    const sample = document.querySelector<HTMLElement>(
      '.ui-metric-frame-sample'
    )!;
    const stampEl = document.querySelector<HTMLElement>(
      '.ui-metric-frame-asof'
    )!;
    expect(sample.textContent).toBe('');
    expect(getComputedStyle(sample).display).toBe('none');
    expect(getComputedStyle(stampEl).marginInlineStart).toBe('auto');
  });

  it('adds no containing block, so absolutely placed content keeps its anchor', () => {
    cleanup = mount(() => 'ready');
    const root = document.querySelector<HTMLElement>('.ui-metric-frame')!;
    expect(['', 'static']).toContain(getComputedStyle(root).position);
  });
});

describe('MetricFrame header and notice with the compiled stylesheet', () => {
  it('gives up the empty header box in ready, so no gap sits above the value', () => {
    cleanup = mount(() => 'ready');
    expect(getComputedStyle(head()).display).toBe('contents');
  });

  it('keeps the header box when a state tag shows', () => {
    cleanup = mount(() => 'stale');
    expect(getComputedStyle(head()).display).toBe('flex');
  });

  it('puts the state tag at the inline end even when it is alone', () => {
    cleanup = mount(() => 'stale');
    expect(getComputedStyle(tag()).marginInlineStart).toBe('auto');
  });

  it.each(['stale', 'empty', 'error'] as const)(
    'hides an empty notice in %s',
    state => {
      cleanup = mount(() => state);
      expect(notice().textContent).toBe('');
      expect(getComputedStyle(notice()).display).toBe('none');
    }
  );

  it.each(['stale', 'empty', 'error'] as const)(
    'shows a notice with a message in %s',
    state => {
      cleanup = mount(() => state, 'Source is behind');
      expect(getComputedStyle(notice()).display).toBe('block');
    }
  );
});

describe('MetricFrame nested in a ready frame, with the compiled stylesheet', () => {
  // A project card (ready) holding tiles: the card's state must not reach
  // the tiles' own titles.
  function mountNested(state: MetricState) {
    const style = document.createElement('style');
    style.textContent = css;
    document.head.appendChild(style);
    const tile = StatTile({
      label: 'Fresh backups',
      value: '4',
      state,
      level: 4,
    });
    const card = MetricFrame({ label: 'Gliora', level: 3, content: tile });
    document.body.appendChild(card.el);
    return () => {
      card.destroy();
      card.el.remove();
      style.remove();
    };
  }
  const tileTitle = () => document.querySelector<HTMLElement>('h4')!;

  it.each(['loading', 'empty', 'error'] as const)(
    "keeps a nested tile's title visible in %s",
    state => {
      cleanup = mountNested(state);
      expect(shown(tileTitle())).toBe(true);
    }
  );

  it.each(['ready', 'stale'] as const)(
    "still hides a nested tile's title in %s, where the tile prints it",
    state => {
      cleanup = mountNested(state);
      expect(shown(tileTitle())).toBe(false);
    }
  );

  it('lets the header wrap, so a long title and its tag fit a narrow tile', () => {
    cleanup = mountNested('error');
    const tileHead = document.querySelectorAll<HTMLElement>(
      '.ui-metric-frame-head'
    )[1];
    expect(getComputedStyle(tileHead).flexWrap).toBe('wrap');
  });
});
