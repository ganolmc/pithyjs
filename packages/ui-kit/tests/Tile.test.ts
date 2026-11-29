// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { axe } from 'vitest-axe';
import { signal } from '@pithyjs/signals';
import { Tile, type TileProps } from '../src/atoms/content/tile/Tile';
import { Icon } from '../src/atoms/content/icon/Icon';
import type { PithyNode } from '@pithyjs/compiler';
import { createParity, mount, normalize } from './helpers/aotParity';

/* ------------------------------------------------------------------ */
/*  AST helpers (mirrors Card.test.ts)                                 */
/* ------------------------------------------------------------------ */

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

/* ------------------------------------------------------------------ */
/*  Mount helper                                                       */
/* ------------------------------------------------------------------ */

function renderTile(props: TileProps, nodes: PithyNode[] = []) {
  const prevContext = (globalThis as any).__pithyComponentContext;
  const prevGetter = (globalThis as any).__getComponentContext;
  (globalThis as any).__pithyComponentContext = { __childAstNodes: nodes };
  try {
    const result = Tile(props);
    const container = document.createElement('div');
    container.appendChild(result.el);
    document.body.appendChild(container);
    return { ...result, container };
  } finally {
    (globalThis as any).__pithyComponentContext = prevContext;
    (globalThis as any).__getComponentContext = prevGetter;
  }
}

function getTileEl(container: HTMLElement): HTMLButtonElement {
  const el = container.querySelector(
    'button.ui-tile'
  ) as HTMLButtonElement | null;
  if (!el) throw new Error("Tile did not render a <button class='ui-tile'>");
  return el;
}

/* ------------------------------------------------------------------ */
/*  Tests                                                              */
/* ------------------------------------------------------------------ */

describe('<Tile> Content Component', () => {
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

  // ================================================================
  // Basic rendering
  // ================================================================
  describe('Basic rendering', () => {
    // @codex:example pithy.ui-kit.tile
    it("renders a <button type='button'> with ui-tile class", () => {
      const { container } = renderTile({ label: 'Card' });
      const el = getTileEl(container);
      expect(el.tagName).toBe('BUTTON');
      expect(el.type).toBe('button');
      expect(el.classList.contains('ui-tile')).toBe(true);
    });

    it('renders the label inside .ui-tile-label', () => {
      const { container } = renderTile({ label: 'Card' });
      const el = getTileEl(container);
      const labelEl = el.querySelector('.ui-tile-label');
      expect(labelEl?.textContent).toBe('Card');
    });

    it('uses label as default aria-label when ariaLabel is omitted', () => {
      const { container } = renderTile({ label: 'Card' });
      const el = getTileEl(container);
      expect(el.getAttribute('aria-label')).toBe('Card');
    });

    it('ariaLabel prop overrides label as accessible name', () => {
      const { container } = renderTile({
        label: 'C',
        ariaLabel: 'Insert Card component',
      });
      const el = getTileEl(container);
      expect(el.getAttribute('aria-label')).toBe('Insert Card component');
    });

    it('does not render a media slot when no children are projected', () => {
      const { container } = renderTile({ label: 'Card' });
      const el = getTileEl(container);
      expect(el.querySelector('.ui-tile-media')).toBeNull();
    });

    it('renders projected children inside an aria-hidden media slot', () => {
      const { container } = renderTile({ label: 'Card' }, [
        elNode('span', { class: 'glyph' }, []),
      ]);
      const el = getTileEl(container);
      const media = el.querySelector('.ui-tile-media');
      expect(media).not.toBeNull();
      expect(media?.getAttribute('aria-hidden')).toBe('true');
      expect(media?.querySelector('span.glyph')).not.toBeNull();
    });
  });

  // ================================================================
  // Selected state
  // ================================================================
  describe('Selected state', () => {
    it('does not set aria-pressed when selected is omitted', () => {
      const { container } = renderTile({ label: 'Card' });
      const el = getTileEl(container);
      expect(el.hasAttribute('aria-pressed')).toBe(false);
      expect(el.dataset.selected).toBeUndefined();
    });

    it("applies data-selected + aria-pressed='true' when selected is true", () => {
      const { container } = renderTile({ label: 'Card', selected: true });
      const el = getTileEl(container);
      expect(el.dataset.selected).toBe('true');
      expect(el.getAttribute('aria-pressed')).toBe('true');
    });

    it("aria-pressed='false' when selected is explicitly false", () => {
      const { container } = renderTile({ label: 'Card', selected: false });
      const el = getTileEl(container);
      expect(el.dataset.selected).toBeUndefined();
      expect(el.getAttribute('aria-pressed')).toBe('false');
    });

    it('reactive selected accessor updates aria-pressed without remount', () => {
      const sel = signal(false);
      const { container } = renderTile({
        label: 'Card',
        selected: () => sel(),
      });
      const el = getTileEl(container);
      expect(el.getAttribute('aria-pressed')).toBe('false');
      sel.set(true);
      expect(el.getAttribute('aria-pressed')).toBe('true');
      expect(el.dataset.selected).toBe('true');
      sel.set(false);
      expect(el.getAttribute('aria-pressed')).toBe('false');
      expect(el.dataset.selected).toBeUndefined();
    });
  });

  // ================================================================
  // Disabled state
  // ================================================================
  describe('Disabled state', () => {
    it('sets the disabled attribute when disabled is true', () => {
      const { container } = renderTile({ label: 'Card', disabled: true });
      const el = getTileEl(container);
      expect(el.disabled).toBe(true);
      expect(el.dataset.disabled).toBe('true');
    });

    it('reactive disabled accessor toggles the disabled attribute', () => {
      const dis = signal(false);
      const { container } = renderTile({
        label: 'Card',
        disabled: () => dis(),
      });
      const el = getTileEl(container);
      expect(el.disabled).toBe(false);
      dis.set(true);
      expect(el.disabled).toBe(true);
      expect(el.dataset.disabled).toBe('true');
    });
  });

  // ================================================================
  // Click handler
  // ================================================================
  describe('Click handler', () => {
    it('invokes onClick when clicked', () => {
      const handler = vi.fn();
      const { container } = renderTile({ label: 'Card', onClick: handler });
      const el = getTileEl(container);
      el.click();
      expect(handler).toHaveBeenCalledTimes(1);
    });

    it('does not invoke onClick when disabled', () => {
      const handler = vi.fn();
      const { container } = renderTile({
        label: 'Card',
        disabled: true,
        onClick: handler,
      });
      const el = getTileEl(container);
      el.click();
      expect(handler).not.toHaveBeenCalled();
    });

    it('respects reactive disabled changes', () => {
      const handler = vi.fn();
      const dis = signal(false);
      const { container } = renderTile({
        label: 'Card',
        disabled: () => dis(),
        onClick: handler,
      });
      const el = getTileEl(container);
      el.click();
      expect(handler).toHaveBeenCalledTimes(1);
      dis.set(true);
      el.click();
      expect(handler).toHaveBeenCalledTimes(1);
    });
  });

  // ================================================================
  // Validation (DEV warnings)
  // ================================================================
  describe('Validation', () => {
    it('warns when label is empty', () => {
      const spy = vi.spyOn(console, 'warn').mockImplementation(() => {});
      renderTile({ label: '' });
      expect(spy).toHaveBeenCalledWith(
        expect.stringContaining('`label` is required')
      );
      spy.mockRestore();
    });

    it('warns when label is whitespace-only', () => {
      const spy = vi.spyOn(console, 'warn').mockImplementation(() => {});
      renderTile({ label: '   ' });
      expect(spy).toHaveBeenCalledWith(
        expect.stringContaining('`label` is required')
      );
      spy.mockRestore();
    });
  });

  // ================================================================
  // Destroy contract
  // ================================================================
  describe('Destroy contract', () => {
    it('removes children on destroy', () => {
      const { container, destroy } = renderTile({ label: 'Card' });
      const el = getTileEl(container);
      expect(el.children.length).toBeGreaterThan(0);
      destroy();
      expect(el.children.length).toBe(0);
    });

    it('disposes the reactive effect on destroy', () => {
      const sel = signal(false);
      const { container, destroy } = renderTile({
        label: 'Card',
        selected: () => sel(),
      });
      const el = getTileEl(container);
      sel.set(true);
      expect(el.getAttribute('aria-pressed')).toBe('true');
      destroy();
      // After destroy, further signal updates should not re-run apply.
      sel.set(false);
      // aria-pressed remains at the last applied value before destroy.
      expect(el.getAttribute('aria-pressed')).toBe('true');
    });

    it('removes the click listener on destroy', () => {
      const handler = vi.fn();
      const { container, destroy } = renderTile({
        label: 'Card',
        onClick: handler,
      });
      const el = getTileEl(container);
      destroy();
      el.click();
      expect(handler).not.toHaveBeenCalled();
    });
  });

  // ================================================================
  // Passthroughs (draggable, data, native event listeners, labelRef)
  // ================================================================
  describe('Passthroughs', () => {
    it('sets the native draggable attribute when draggable=true', () => {
      const { container } = renderTile({ label: 'Card', draggable: true });
      const el = getTileEl(container);
      expect(el.draggable).toBe(true);
    });

    it('emits data-* attrs from the data prop (camelCase → kebab-case)', () => {
      const { container } = renderTile({
        label: 'Card',
        data: { componentId: 'card', level: 'atom' },
      });
      const el = getTileEl(container);
      expect(el.getAttribute('data-component-id')).toBe('card');
      expect(el.getAttribute('data-level')).toBe('atom');
    });

    it('forwards native dragstart / dragend listeners', () => {
      const onStart = vi.fn();
      const onEnd = vi.fn();
      const { container } = renderTile({
        label: 'Card',
        onDragStart: onStart,
        onDragEnd: onEnd,
      });
      const el = getTileEl(container);
      el.dispatchEvent(new Event('dragstart'));
      el.dispatchEvent(new Event('dragend'));
      expect(onStart).toHaveBeenCalledTimes(1);
      expect(onEnd).toHaveBeenCalledTimes(1);
    });

    it('forwards native animationend listener', () => {
      const onAnim = vi.fn();
      const { container } = renderTile({
        label: 'Card',
        onAnimationEnd: onAnim,
      });
      const el = getTileEl(container);
      el.dispatchEvent(new Event('animationend'));
      expect(onAnim).toHaveBeenCalledTimes(1);
    });

    it('invokes labelRef once with the label span after mount', () => {
      const ref = vi.fn();
      const { container } = renderTile({ label: 'Card', labelRef: ref });
      const el = getTileEl(container);
      const labelSpan = el.querySelector('.ui-tile-label');
      expect(ref).toHaveBeenCalledTimes(1);
      expect(ref).toHaveBeenCalledWith(labelSpan);
    });

    it('invokes mediaRef with the media span even with no children', () => {
      // The no-children case is the one that matters: a caller mounting its
      // own media passes none, so the span has to exist for `mediaRef` alone.
      const ref = vi.fn();
      const { container } = renderTile({ label: 'Card', mediaRef: ref });
      const mediaSpan = getTileEl(container).querySelector('.ui-tile-media');
      expect(mediaSpan).toBeTruthy();
      expect(mediaSpan!.getAttribute('aria-hidden')).toBe('true');
      expect(ref).toHaveBeenCalledTimes(1);
      expect(ref).toHaveBeenCalledWith(mediaSpan);
    });

    it('emits no media span without children and without mediaRef', () => {
      const { container } = renderTile({ label: 'Card' });
      expect(getTileEl(container).querySelector('.ui-tile-media')).toBeNull();
    });

    it('removes drag / animation listeners on destroy', () => {
      const onStart = vi.fn();
      const onAnim = vi.fn();
      const { container, destroy } = renderTile({
        label: 'Card',
        onDragStart: onStart,
        onAnimationEnd: onAnim,
      });
      const el = getTileEl(container);
      destroy();
      el.dispatchEvent(new Event('dragstart'));
      el.dispatchEvent(new Event('animationend'));
      expect(onStart).not.toHaveBeenCalled();
      expect(onAnim).not.toHaveBeenCalled();
    });
  });

  // ================================================================
  // mediaRef renders the same on every compile path
  // ================================================================
  describe('mediaRef compile-path parity', () => {
    const { renderAot, renderDev, renderJit } = createParity({ Icon, Tile });

    it('a component mounted in mediaRef renders identically in dev, AOT and JIT', () => {
      // `renderChildren()` leaves Tile's component context installed, so an
      // `Icon()` created inside the callback re-read Tile's own projected
      // children: dev and JIT put a second copy of `<b>child</b>` inside the
      // icon span and no <svg>, where AOT drew the glyph. `captureChildren()`
      // clears the context, which is what makes the three agree.
      const cap = (el: HTMLElement) => {
        el.replaceChildren(Icon({ name: 'check', decorative: true }).el);
      };
      const template = `<Tile label="'X'" mediaRef="cap"><b>child</b></Tile>`;

      const [dev, aot, jit] = ([renderDev, renderAot, renderJit] as const).map(
        render => normalize(mount(render(template, { cap })))
      );

      expect(dev).toBe(aot);
      expect(jit).toBe(aot);
      // Non-vacuous: the glyph is actually there, and the projected child is
      // not duplicated into it.
      expect(aot).toContain('<polyline');
      expect(aot).not.toContain('<b>child</b>');
    });
  });

  // ================================================================
  // Accessibility — axe-core
  // ================================================================
  describe('Accessibility (axe-core)', () => {
    it('default tile passes axe', async () => {
      const { container } = renderTile({ label: 'Card' });
      const results = await axe(container);
      expect(results.violations).toEqual([]);
    });

    it('selected tile passes axe', async () => {
      const { container } = renderTile({ label: 'Card', selected: true });
      const results = await axe(container);
      expect(results.violations).toEqual([]);
    });

    it('disabled tile passes axe', async () => {
      const { container } = renderTile({ label: 'Card', disabled: true });
      const results = await axe(container);
      expect(results.violations).toEqual([]);
    });
  });
});
