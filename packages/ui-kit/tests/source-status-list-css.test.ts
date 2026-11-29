// @vitest-environment jsdom
import { describe, it, expect, afterEach } from 'vitest';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import * as sass from 'sass';
import { SourceStatusList } from '../src/atoms/data/source-status-list/SourceStatusList';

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
    return new URL(pathToFileURL(path.resolve(__dirname, root + sub)).href);
  },
};

const compile = (file: string) =>
  sass.compile(path.resolve(__dirname, file), {
    importers: [workspaceImporter],
  }).css;

// Text and Badge load first in the barrel too; the list sheet goes FIRST here
// so its rules must win on specificity, not on source order.
const css =
  compile('../src/atoms/data/source-status-list/source-status-list.scss') +
  compile('../src/atoms/content/text/text.scss') +
  compile('../src/atoms/content/badge/badge.scss');

let cleanup: (() => void) | undefined;
afterEach(() => {
  cleanup?.();
  cleanup = undefined;
});

function mount(status: 'live' | 'silent' | 'down') {
  const style = document.createElement('style');
  style.textContent = css;
  document.head.appendChild(style);
  const list = SourceStatusList({
    sources: [
      { id: 'a', name: 'Web', status, lastEventAt: '2026-11-19T08:12:00Z' },
    ],
  });
  document.body.appendChild(list.el);
  cleanup = () => {
    list.destroy();
    list.el.remove();
    style.remove();
  };
  const color = (sel: string) =>
    getComputedStyle(list.el.querySelector<HTMLElement>(sel)!).color;
  return color;
}

const styleOf = (sel: string) =>
  getComputedStyle(document.querySelector<HTMLElement>(sel)!);

describe('SourceStatusList with the compiled stylesheet', () => {
  // @codex:example pithy.ui-kit.source-status-list
  it('tints a silent row name and last event over the Text colour', () => {
    const live = mount('live');
    const liveName = live('.ui-source-status-name');
    const liveLast = live('.ui-source-status-last');
    cleanup?.();

    const silent = mount('silent');
    expect(silent('.ui-source-status-name')).not.toBe(liveName);
    expect(silent('.ui-source-status-last')).not.toBe(liveLast);
    expect(silent('.ui-source-status-name')).toBe(
      silent('.ui-source-status-last')
    );
  });

  it('tints a down row like a silent one', () => {
    const live = mount('live');
    const liveName = live('.ui-source-status-name');
    cleanup?.();
    const silent = mount('silent');
    const silentName = silent('.ui-source-status-name');
    cleanup?.();
    const downName = mount('down')('.ui-source-status-name');
    expect(downName).not.toBe(liveName);
    expect(downName).toBe(silentName);
  });

  it('hides the response-time label visually only', () => {
    const style = document.createElement('style');
    style.textContent = css;
    document.head.appendChild(style);
    const list = SourceStatusList({
      sources: [{ id: 'a', name: 'Gliora', status: 'live', responseTimeMs: 9 }],
    });
    document.body.appendChild(list.el);
    cleanup = () => {
      list.destroy();
      list.el.remove();
      style.remove();
    };
    const label = styleOf('.ui-source-status-time-label');
    expect(label.position).toBe('absolute');
    expect(label.display).not.toBe('none');
  });

  // jsdom has no layout, so this pins the declaration: without it the list
  // collapses to 0 wide inside a centring or flex parent (inline-size containment).
  it('fills its container so inline-size containment cannot collapse it', () => {
    mount('live');
    const list = document.querySelector<HTMLElement>('.ui-source-status')!;
    expect(getComputedStyle(list).inlineSize).toBe('100%');
  });

  it('drops the Badge inline margin on the status word', () => {
    mount('live');
    expect(styleOf('.ui-badge.ui-source-status-word').marginInlineStart).toBe(
      '0px'
    );
  });

  it('caps the status word at its cell so a long word cannot overflow', () => {
    mount('live');
    expect(styleOf('.ui-badge.ui-source-status-word').maxInlineSize).toBe(
      'min(12rem, 100%)'
    );
  });

  it('gives the name a line of its own in the narrow layout', () => {
    mount('live');
    const areas = styleOf('.ui-source-status-row').gridTemplateAreas;
    expect(areas.replace(/\s+/g, ' ')).toBe('"dot name" "dot meta"');
    expect(styleOf('.ui-source-status-meta').flexWrap).toBe('wrap');
  });

  it('hides the list with the hidden attribute on its own stylesheet', () => {
    mount('live');
    const list = document.querySelector<HTMLElement>('.ui-source-status')!;
    list.hidden = true;
    expect(getComputedStyle(list).display).toBe('none');
  });
});
