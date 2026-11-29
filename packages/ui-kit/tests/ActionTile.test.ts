// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { axe } from 'vitest-axe';
import { signal } from '@pithyjs/signals';
import {
  ActionTile,
  type ActionTileProps,
} from '../src/atoms/content/action-tile/ActionTile';
import type { PithyNode } from '@pithyjs/compiler';

let nodeIdCounter = 0;
function nid(prefix: string) {
  return `${prefix}-${++nodeIdCounter}`;
}

function elNode(
  tagName: string,
  attrs: Record<string, string> = {},
  children: PithyNode[] = []
): PithyNode {
  return {
    type: 'element',
    tagName,
    nodeId: nid(tagName),
    attrs,
    children,
  } as PithyNode;
}

function renderActionTile(props: ActionTileProps, nodes: PithyNode[] = []) {
  const prevContext = (globalThis as any).__pithyComponentContext;
  const prevGetter = (globalThis as any).__getComponentContext;
  (globalThis as any).__pithyComponentContext = { __childAstNodes: nodes };
  try {
    const result = ActionTile(props);
    const container = document.createElement('div');
    container.appendChild(result.el);
    document.body.appendChild(container);
    return { ...result, container };
  } finally {
    (globalThis as any).__pithyComponentContext = prevContext;
    (globalThis as any).__getComponentContext = prevGetter;
  }
}

function getEl(container: HTMLElement): HTMLButtonElement {
  const el = container.querySelector(
    'button.ui-action-tile'
  ) as HTMLButtonElement | null;
  if (!el)
    throw new Error(
      "ActionTile did not render a <button class='ui-action-tile'>"
    );
  return el;
}

describe('<ActionTile> Content Component', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
    nodeIdCounter = 0;
    (globalThis as any).__pithyComponentContext = undefined;
    (globalThis as any).__getComponentContext = undefined;
  });

  afterEach(() => {
    document.body.innerHTML = '';
    (globalThis as any).__pithyComponentContext = undefined;
    (globalThis as any).__getComponentContext = undefined;
  });

  describe('Basic rendering', () => {
    // @codex:example pithy.ui-kit.action-tile
    it("renders a <button type='button'> with ui-action-tile class", () => {
      const { container } = renderActionTile({ title: 'Share Preview' });
      const el = getEl(container);
      expect(el.tagName).toBe('BUTTON');
      expect(el.type).toBe('button');
      expect(el.classList.contains('ui-action-tile')).toBe(true);
    });

    it('renders title and description text', () => {
      const { container } = renderActionTile({
        title: 'Share Preview',
        description: 'One self-contained HTML file',
      });
      const el = getEl(container);
      expect(el.querySelector('.ui-action-tile-title')?.textContent).toBe(
        'Share Preview'
      );
      expect(el.querySelector('.ui-action-tile-desc')?.textContent).toBe(
        'One self-contained HTML file'
      );
    });

    it('omits the description element when no description is given', () => {
      const { container } = renderActionTile({ title: 'Go Live' });
      const el = getEl(container);
      expect(el.querySelector('.ui-action-tile-desc')).toBeNull();
    });

    it('derives the accessible name from title + description', () => {
      const { container } = renderActionTile({
        title: 'Share Preview',
        description: 'One self-contained HTML file',
      });
      const el = getEl(container);
      expect(el.getAttribute('aria-label')).toBe(
        'Share Preview. One self-contained HTML file'
      );
    });

    it('ariaLabel prop overrides the derived accessible name', () => {
      const { container } = renderActionTile({
        title: 'Share Preview',
        ariaLabel: 'Share a preview link',
      });
      const el = getEl(container);
      expect(el.getAttribute('aria-label')).toBe('Share a preview link');
    });

    it('does not render a media slot when no children are projected', () => {
      const { container } = renderActionTile({ title: 'Go Live' });
      const el = getEl(container);
      expect(el.querySelector('.ui-action-tile-media')).toBeNull();
    });

    it('renders projected children inside an aria-hidden media slot', () => {
      const { container } = renderActionTile({ title: 'Share Preview' }, [
        elNode('span', { class: 'glyph' }, []),
      ]);
      const el = getEl(container);
      const media = el.querySelector('.ui-action-tile-media');
      expect(media).not.toBeNull();
      expect(media?.getAttribute('aria-hidden')).toBe('true');
      expect(media?.querySelector('span.glyph')).not.toBeNull();
    });
  });

  describe('Loading state', () => {
    it('sets aria-busy + data-loading when loading is true', () => {
      const { container } = renderActionTile({
        title: 'Download',
        loading: true,
      });
      const el = getEl(container);
      expect(el.getAttribute('aria-busy')).toBe('true');
      expect(el.dataset.loading).toBe('true');
    });

    it('reactive loading accessor toggles aria-busy without remount', () => {
      const busy = signal(false);
      const { container } = renderActionTile({
        title: 'Download',
        loading: () => busy(),
      });
      const el = getEl(container);
      expect(el.hasAttribute('aria-busy')).toBe(false);
      busy.set(true);
      expect(el.getAttribute('aria-busy')).toBe('true');
      busy.set(false);
      expect(el.hasAttribute('aria-busy')).toBe(false);
    });
  });

  describe('Disabled state', () => {
    it('sets aria-disabled + data-disabled when disabled is true', () => {
      const { container } = renderActionTile({
        title: 'Go Live',
        disabled: true,
      });
      const el = getEl(container);
      expect(el.getAttribute('aria-disabled')).toBe('true');
      expect(el.dataset.disabled).toBe('true');
    });
  });

  describe('Click handler', () => {
    it('invokes onClick when clicked', () => {
      const handler = vi.fn();
      const { container } = renderActionTile({
        title: 'Share Preview',
        onClick: handler,
      });
      getEl(container).click();
      expect(handler).toHaveBeenCalledTimes(1);
    });

    it('does not invoke onClick when disabled', () => {
      const handler = vi.fn();
      const { container } = renderActionTile({
        title: 'Share Preview',
        disabled: true,
        onClick: handler,
      });
      getEl(container).click();
      expect(handler).not.toHaveBeenCalled();
    });

    it('does not invoke onClick while loading', () => {
      const handler = vi.fn();
      const { container } = renderActionTile({
        title: 'Download',
        loading: true,
        onClick: handler,
      });
      getEl(container).click();
      expect(handler).not.toHaveBeenCalled();
    });
  });

  describe('Validation', () => {
    it('warns when title is empty', () => {
      const spy = vi.spyOn(console, 'warn').mockImplementation(() => {});
      renderActionTile({ title: '' });
      expect(spy).toHaveBeenCalledWith(
        expect.stringContaining('`title` is required')
      );
      spy.mockRestore();
    });
  });

  describe('Destroy contract', () => {
    it('removes the click listener on destroy', () => {
      const handler = vi.fn();
      const { container, destroy } = renderActionTile({
        title: 'Share Preview',
        onClick: handler,
      });
      const el = getEl(container);
      destroy();
      el.click();
      expect(handler).not.toHaveBeenCalled();
    });

    it('disposes the reactive effect on destroy', () => {
      const busy = signal(false);
      const { container, destroy } = renderActionTile({
        title: 'Download',
        loading: () => busy(),
      });
      const el = getEl(container);
      busy.set(true);
      expect(el.getAttribute('aria-busy')).toBe('true');
      destroy();
      busy.set(false);
      expect(el.getAttribute('aria-busy')).toBe('true');
    });
  });

  describe('Accessibility (axe-core)', () => {
    it('default action tile passes axe', async () => {
      const { container } = renderActionTile({
        title: 'Share Preview',
        description: 'One self-contained HTML file',
      });
      const results = await axe(container);
      expect(results.violations).toEqual([]);
    });

    it('loading action tile passes axe', async () => {
      const { container } = renderActionTile({
        title: 'Download',
        loading: true,
      });
      const results = await axe(container);
      expect(results.violations).toEqual([]);
    });

    it('disabled action tile passes axe', async () => {
      const { container } = renderActionTile({
        title: 'Go Live',
        disabled: true,
      });
      const results = await axe(container);
      expect(results.violations).toEqual([]);
    });
  });
});
