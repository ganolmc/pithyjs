// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { axe } from 'vitest-axe';
import { signal } from '@pithyjs/signals';
import { Stat, type StatProps } from '../src/atoms/content/stat/Stat';
import { SEMANTIC_COLORS } from '../src/shared/types';

/* ------------------------------------------------------------------ */
/*  Helpers                                                            */
/* ------------------------------------------------------------------ */

function mount(props: StatProps) {
  const result = Stat(props);
  const container = document.createElement('div');
  container.appendChild(result.el);
  document.body.appendChild(container);
  return { ...result, container };
}

function getStatEl(container: HTMLElement): HTMLElement {
  const el = container.querySelector('.ui-stat') as HTMLElement | null;
  if (!el) throw new Error("Stat did not render a '.ui-stat' element");
  return el;
}

/* ------------------------------------------------------------------ */
/*  Tests                                                              */
/* ------------------------------------------------------------------ */

describe('<Stat> Content Component', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
    (globalThis as any).__pithyComponentContext = undefined;
  });

  afterEach(() => {
    document.body.innerHTML = '';
    (globalThis as any).__pithyComponentContext = undefined;
  });

  // ================================================================
  // Basic rendering
  // ================================================================
  describe('Basic rendering', () => {
    it('renders a .ui-stat element', () => {
      const { container } = mount({ value: '100', label: 'Users' });
      const el = getStatEl(container);
      expect(el).toBeTruthy();
    });

    it('renders the value in .ui-stat-value', () => {
      const { container } = mount({ value: '0.8 KB', label: 'Bundle size' });
      const el = getStatEl(container);
      const value = el.querySelector('.ui-stat-value');
      expect(value!.textContent).toBe('0.8 KB');
    });

    it('renders the label in .ui-stat-label', () => {
      const { container } = mount({ value: '100', label: 'Users' });
      const el = getStatEl(container);
      const label = el.querySelector('.ui-stat-label');
      expect(label!.textContent).toBe('Users');
    });

    it('renders value before label in reading order', () => {
      const { container } = mount({ value: 'AAA', label: 'Accessibility' });
      const el = getStatEl(container);
      const kids = Array.from(el.children);
      const valueIdx = kids.findIndex(k =>
        k.classList.contains('ui-stat-value')
      );
      const labelIdx = kids.findIndex(k =>
        k.classList.contains('ui-stat-label')
      );
      expect(valueIdx).toBeLessThan(labelIdx);
    });

    it('does not render a description by default', () => {
      const { container } = mount({ value: '100', label: 'Users' });
      const el = getStatEl(container);
      expect(el.querySelector('.ui-stat-description')).toBeNull();
    });

    it('renders description in .ui-stat-description when provided', () => {
      const { container } = mount({
        value: '100',
        label: 'Users',
        description: 'up 12% this month',
      });
      const el = getStatEl(container);
      const desc = el.querySelector('.ui-stat-description');
      expect(desc).toBeTruthy();
      expect(desc!.textContent).toBe('up 12% this month');
    });

    it('renders description after label in reading order', () => {
      const { container } = mount({
        value: '100',
        label: 'Users',
        description: 'growing',
      });
      const el = getStatEl(container);
      const kids = Array.from(el.children);
      const labelIdx = kids.findIndex(k =>
        k.classList.contains('ui-stat-label')
      );
      const descIdx = kids.findIndex(k =>
        k.classList.contains('ui-stat-description')
      );
      expect(labelIdx).toBeLessThan(descIdx);
    });

    it('applies id to the root element', () => {
      const { container } = mount({ value: '1', label: 'x', id: 'my-stat' });
      const el = getStatEl(container);
      expect(el.id).toBe('my-stat');
    });
  });

  // ================================================================
  // Color variants
  // ================================================================
  describe('Color variants', () => {
    it('sets no data-color by default (normal text color)', () => {
      const { container } = mount({ value: '100', label: 'Users' });
      const el = getStatEl(container);
      expect(el.hasAttribute('data-color')).toBe(false);
    });

    for (const color of SEMANTIC_COLORS) {
      it(`applies data-color="${color}"`, () => {
        const { container } = mount({ value: '100', label: 'Users', color });
        const el = getStatEl(container);
        expect(el.getAttribute('data-color')).toBe(color);
      });
    }

    it('updates data-color reactively from a signal accessor', () => {
      const color = signal<(typeof SEMANTIC_COLORS)[number]>('success');
      const { el, destroy } = Stat({
        value: '100',
        label: 'Users',
        color: () => color(),
      });
      const stat = el as HTMLElement;
      expect(stat.getAttribute('data-color')).toBe('success');
      color.set('danger');
      expect(stat.getAttribute('data-color')).toBe('danger');
      destroy();
    });

    it('warns on invalid color and falls back (no data-color)', () => {
      const spy = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const { container } = mount({
        value: '1',
        label: 'x',
        color: 'nope' as any,
      });
      const el = getStatEl(container);
      expect(el.hasAttribute('data-color')).toBe(false);
      expect(spy).toHaveBeenCalledWith(
        expect.stringContaining('Invalid color')
      );
      spy.mockRestore();
    });
  });

  // ================================================================
  // Alignment
  // ================================================================
  describe('Alignment', () => {
    it('defaults to data-align="start"', () => {
      const { container } = mount({ value: '1', label: 'x' });
      const el = getStatEl(container);
      expect(el.getAttribute('data-align')).toBe('start');
    });

    for (const align of ['start', 'center', 'end'] as const) {
      it(`applies data-align="${align}"`, () => {
        const { container } = mount({ value: '1', label: 'x', align });
        const el = getStatEl(container);
        expect(el.getAttribute('data-align')).toBe(align);
      });
    }

    it('warns on invalid align and falls back to start', () => {
      const spy = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const { container } = mount({
        value: '1',
        label: 'x',
        align: 'top' as any,
      });
      const el = getStatEl(container);
      expect(el.getAttribute('data-align')).toBe('start');
      expect(spy).toHaveBeenCalledWith(
        expect.stringContaining('Invalid align')
      );
      spy.mockRestore();
    });
  });

  // ================================================================
  // Reactive content
  // ================================================================
  describe('Reactive content props', () => {
    it('updates value when its signal changes', () => {
      const v = signal('100');
      const { el, destroy } = Stat({ value: () => v(), label: 'Users' });
      const stat = el as HTMLElement;
      document.body.appendChild(stat);
      expect(stat.querySelector('.ui-stat-value')!.textContent).toBe('100');
      v.set('250');
      expect(stat.querySelector('.ui-stat-value')!.textContent).toBe('250');
      destroy();
    });

    it('updates label when its signal changes', () => {
      const l = signal('Users');
      const { el, destroy } = Stat({ value: '100', label: () => l() });
      const stat = el as HTMLElement;
      document.body.appendChild(stat);
      expect(stat.querySelector('.ui-stat-label')!.textContent).toBe('Users');
      l.set('Members');
      expect(stat.querySelector('.ui-stat-label')!.textContent).toBe('Members');
      destroy();
    });

    it('updates description when its signal changes', () => {
      const d = signal('a');
      const { el, destroy } = Stat({
        value: '1',
        label: 'x',
        description: () => d(),
      });
      const stat = el as HTMLElement;
      document.body.appendChild(stat);
      expect(stat.querySelector('.ui-stat-description')!.textContent).toBe('a');
      d.set('b');
      expect(stat.querySelector('.ui-stat-description')!.textContent).toBe('b');
      destroy();
    });
  });

  // ================================================================
  // Destroy contract
  // ================================================================
  describe('Destroy contract', () => {
    it('cleans up DOM on destroy()', () => {
      const { container, destroy } = mount({ value: '100', label: 'Users' });
      const el = getStatEl(container);
      expect(el.childNodes.length).toBeGreaterThan(0);
      destroy();
      expect(el.childNodes.length).toBe(0);
    });

    it('double-destroy is safe', () => {
      const { destroy } = mount({ value: '100', label: 'Users' });
      destroy();
      expect(() => destroy()).not.toThrow();
    });

    it('stops reactive effects after destroy()', () => {
      const v = signal('100');
      const { el, destroy } = Stat({ value: () => v(), label: 'x' });
      const stat = el as HTMLElement;
      destroy();
      // After destroy the node is cleared; updating the signal must not throw.
      expect(() => v.set('999')).not.toThrow();
    });
  });

  // ================================================================
  // Accessibility — axe-core
  // ================================================================
  describe('Accessibility (axe-core)', () => {
    it('basic stat passes axe', async () => {
      const { container } = mount({ value: '100', label: 'Users' });
      const results = await axe(container);
      expect(results.violations).toEqual([]);
    });

    it('stat with description passes axe', async () => {
      const { container } = mount({
        value: '0.8 KB',
        label: 'Bundle size',
        description: 'min + gzip',
      });
      const results = await axe(container);
      expect(results.violations).toEqual([]);
    });

    it('all color variants pass axe', async () => {
      for (const color of SEMANTIC_COLORS) {
        document.body.innerHTML = '';
        const { container } = mount({ value: '100', label: 'Users', color });
        const results = await axe(container);
        expect(results.violations).toEqual([]);
      }
    });
  });
});
